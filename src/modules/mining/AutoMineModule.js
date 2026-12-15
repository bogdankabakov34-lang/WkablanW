'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

const DIRECTIONS = {
  north: new Vec3(0, 0, -1),
  south: new Vec3(0, 0, 1),
  east: new Vec3(1, 0, 0),
  west: new Vec3(-1, 0, 0)
};

class AutoMineModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_mine',
      name: 'Auto Strip / Branch Miner',
      category: 'mining',
      icon: '⛏',
      description: 'Автоматическая проходка шахт: Strip-туннель 1x2 / 2x3, Branch-ответвления или Quarry-карьер. Защита от лавы/воды, авто-спуск на лучшую высоту.',
      priority: 40,
      tickIntervalMs: 350,
      defaultEnabled: false,
      schema: [
        { key: 'mode', label: 'Режим шахты', type: 'select', default: 'strip', options: [
          { value: 'strip', label: 'Strip-туннель (прямой 1x2)' },
          { value: 'wide', label: 'Широкий туннель (2x3)' },
          { value: 'branch', label: 'Branch (главный + боковые ветки)' },
          { value: 'quarry', label: 'Quarry (карьер слоями)' }
        ] },
        { key: 'direction', label: 'Направление проходки', type: 'select', default: 'north', options: [
          { value: 'north', label: 'Север (-Z)' },
          { value: 'south', label: 'Юг (+Z)' },
          { value: 'east', label: 'Восток (+X)' },
          { value: 'west', label: 'Запад (-X)' }
        ] },
        { key: 'targetY', label: 'Целевая высота Y (0 = авто для версии)', type: 'number', default: 0, min: -60, max: 120, step: 1 },
        { key: 'branchSpacing', label: 'Шаг боковых веток (Branch)', type: 'number', default: 4, min: 2, max: 12, step: 1 },
        { key: 'branchLength', label: 'Длина боковой ветки', type: 'number', default: 12, min: 4, max: 40, step: 2 },
        { key: 'quarrySize', label: 'Размер карьера (блоков)', type: 'number', default: 8, min: 3, max: 24, step: 1 },
        { key: 'avoidLiquids', label: 'Стоп/обход перед лавой и водой', type: 'boolean', default: true },
        { key: 'pauseWhenFull', label: 'Пауза при полном инвентаре', type: 'boolean', default: true }
      ]
    });
    this._origin = null;
    this._stepsMined = 0;
  }

  onEnable(session) {
    if (session?.bot?.entity?.position) {
      this._origin = session.bot.entity.position.floored();
    }
    this._stepsMined = 0;
  }

  _hasLiquidAround(bot, pos) {
    const checkOffsets = [
      new Vec3(0, 0, 0), new Vec3(0, 1, 0), new Vec3(0, -1, 0),
      new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)
    ];
    for (const off of checkOffsets) {
      const b = bot.blockAt(pos.plus(off));
      if (b && (b.name === 'lava' || b.name === 'flowing_lava' || b.name === 'water' || b.name === 'flowing_water')) {
        return b.name;
      }
    }
    return null;
  }

  _isSolidDiggable(bot, block) {
    if (!block) return false;
    if (block.name === 'air' || block.name === 'cave_air' || block.name === 'void_air') return false;
    if (block.name === 'bedrock' || block.name === 'water' || block.name === 'lava') return false;
    if (block.name === 'flowing_water' || block.name === 'flowing_lava') return false;
    return typeof bot.canDigBlock === 'function' ? bot.canDigBlock(block) : true;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    if (this.settings.pauseWhenFull && session.getInventoryFillRatio() >= 0.92) {
      this.statusText = 'Инвентарь полон — жду разгрузку';
      session.coordinator.release(this.id);
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Шахта (${this.settings.mode})`, 8000)) {
      this.statusText = 'Пауза (другой модуль)';
      return;
    }

    const pos = bot.entity.position.floored();
    const desiredY = this.settings.targetY !== 0
      ? this.settings.targetY
      : session.compat.getOptimalDiamondY();

    // Если бот выше целевой высоты больше чем на 3 блока — спускаемся ступеньками
    if (pos.y > desiredY + 3 && this.settings.mode !== 'quarry') {
      const dir = DIRECTIONS[this.settings.direction] || DIRECTIONS.north;
      const stepPos = pos.plus(dir).offset(0, -1, 0);
      const targets = [
        pos.plus(dir).offset(0, 1, 0),
        pos.plus(dir),
        stepPos
      ];
      for (const tp of targets) {
        const blk = bot.blockAt(tp);
        if (this._isSolidDiggable(bot, blk)) {
          if (this.settings.avoidLiquids && this._hasLiquidAround(bot, tp)) {
            this.statusText = 'Обнаружена лава/вода при спуске — смена курса';
            this._rotateDirection();
            return;
          }
          await session.equipBestToolForBlock(blk);
          this.statusText = `Спуск к Y=${desiredY} (сейчас Y=${pos.y})`;
          await bot.dig(blk);
          this.incStat('blocksMined', 1);
          session.recordMetric('blocksMined', 1);
          return;
        }
      }
      if (session.moveNear) {
        await session.moveNear(stepPos, 0.5);
      }
      return;
    }

    // Режим Quarry (карьер)
    if (this.settings.mode === 'quarry') {
      await this._tickQuarry(session, pos);
      return;
    }

    // Режим Strip / Wide / Branch
    const dir = DIRECTIONS[this.settings.direction] || DIRECTIONS.north;
    const right = new Vec3(-dir.z, 0, dir.x);
    const front = pos.plus(dir);

    const mineOffsets = this.settings.mode === 'wide'
      ? [
          front.offset(0, 2, 0), front.offset(0, 1, 0), front,
          front.plus(right).offset(0, 2, 0), front.plus(right).offset(0, 1, 0), front.plus(right)
        ]
      : [front.offset(0, 1, 0), front];

    // Проверка на лаву/воду впереди
    if (this.settings.avoidLiquids) {
      const liquid = this._hasLiquidAround(bot, front);
      if (liquid) {
        this.statusText = `Опасность (${liquid})! Поворот туннеля`;
        session.log('warn', `[AutoMine] Обнаружена ${liquid} впереди — поворачиваю туннель`);
        this._rotateDirection();
        return;
      }
    }

    for (const targetPos of mineOffsets) {
      const block = bot.blockAt(targetPos);
      if (this._isSolidDiggable(bot, block)) {
        await session.equipBestToolForBlock(block);
        this.statusText = `Копаю ${block.name} (Y=${pos.y}, пройдено ${this._stepsMined})`;
        await bot.dig(block);
        this.incStat('blocksMined', 1);
        session.recordMetric('blocksMined', 1);
        return;
      }
    }

    // Шагаем вперёд
    this._stepsMined++;
    if (this.settings.mode === 'branch' && this._stepsMined % this.settings.branchLength === 0) {
      this._rotateDirection();
    }

    if (session.moveNear) {
      this.statusText = `Продвижение по туннелю (${this._stepsMined}м)`;
      await session.moveNear(front, 0.5);
    }
  }

  async _tickQuarry(session, pos) {
    const bot = session.bot;
    if (!this._origin) this._origin = pos.clone();
    const size = this.settings.quarrySize;

    for (let dy = 1; dy >= -1; dy--) {
      for (let dx = 0; dx < size; dx++) {
        for (let dz = 0; dz < size; dz++) {
          const p = new Vec3(this._origin.x + dx, pos.y + dy, this._origin.z + dz);
          const block = bot.blockAt(p);
          if (!this._isSolidDiggable(bot, block)) continue;
          if (this.settings.avoidLiquids && this._hasLiquidAround(bot, p)) continue;

          if (bot.entity.position.distanceTo(p) > 4.2 && session.moveNear) {
            this.statusText = `Карьер: подход к (${p.x}, ${p.y}, ${p.z})`;
            session.moveNear(p, 3);
            return;
          }
          await session.equipBestToolForBlock(block);
          this.statusText = `Карьер: копаю ${block.name} (Y=${p.y})`;
          await bot.dig(block);
          this.incStat('blocksMined', 1);
          session.recordMetric('blocksMined', 1);
          return;
        }
      }
    }

    this.statusText = `Карьер: слой Y=${pos.y} очищен`;
  }

  _rotateDirection() {
    const order = ['north', 'east', 'south', 'west'];
    const idx = order.indexOf(this.settings.direction);
    this.settings.direction = order[(idx + 1) % order.length];
  }
}

module.exports = { AutoMineModule };
