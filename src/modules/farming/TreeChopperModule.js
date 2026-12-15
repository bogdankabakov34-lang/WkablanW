'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

class TreeChopperModule extends BaseModule {
  constructor() {
    super({
      id: 'tree_chopper',
      name: 'Auto Lumberjack',
      category: 'farming',
      icon: '🪓',
      description: 'Автоматическая вырубка деревьев всех пород (1.12–1.21+: дуб, берёза, ель, вишня, мангры, бледный дуб, незер-грибы) с авто-посадкой саженцев.',
      priority: 44,
      tickIntervalMs: 350,
      defaultEnabled: false,
      schema: [
        { key: 'radius', label: 'Радиус поиска леса', type: 'number', default: 24, min: 6, max: 48, step: 2 },
        { key: 'replantSaplings', label: 'Авто-посадка саженцев', type: 'boolean', default: true },
        { key: 'maxTrunkHeight', label: 'Макс. высота ствола', type: 'number', default: 12, min: 4, max: 24, step: 1 }
      ]
    });
  }

  _findNearestLog(session) {
    const bot = session.bot;
    if (typeof bot.findBlocks !== 'function') return null;

    const mcBlocks = session.compat.mcData?.blocksByName || {};
    const ids = [];
    for (const [name, info] of Object.entries(mcBlocks)) {
      if (session.compat.isLogBlock(name)) ids.push(info.id);
    }
    if (!ids.length) return null;

    const found = bot.findBlocks({
      matching: ids,
      maxDistance: this.settings.radius,
      count: 24
    });
    if (!found.length) return null;

    const botPos = bot.entity.position;
    // Выбираем ближайший нижний блок ствола (в пределах maxTrunkHeight)
    const valid = found
      .filter((p) => p.y - botPos.y <= this.settings.maxTrunkHeight)
      .sort((a, b) => (a.y - b.y) * 0.4 + (botPos.distanceTo(a) - botPos.distanceTo(b)));

    return valid.length ? bot.blockAt(valid[0]) : null;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    if (session.getInventoryFillRatio() >= 0.95) {
      this.statusText = 'Инвентарь полон';
      session.coordinator.release(this.id);
      return;
    }

    const logBlock = this._findNearestLog(session);
    if (!logBlock) {
      this.statusText = `Деревья не найдены (R=${this.settings.radius})`;
      session.coordinator.release(this.id);
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Рубка: ${logBlock.name}`, 8000)) {
      return;
    }

    const dist = bot.entity.position.distanceTo(logBlock.position);
    if (dist > 4.2) {
      this.statusText = `Иду к дереву (${dist.toFixed(1)}м)`;
      if (session.moveNear) session.moveNear(logBlock.position, 2.5);
      return;
    }

    if (session.stopPathfinding) session.stopPathfinding();

    const groundBlock = bot.blockAt(logBlock.position.offset(0, -1, 0));
    const isBaseLog = groundBlock && (groundBlock.name === 'dirt' || groundBlock.name === 'grass_block' || groundBlock.name === 'grass' || groundBlock.name === 'podzol' || groundBlock.name === 'mud' || groundBlock.name.includes('nylium'));
    const saplingName = session.compat.getSaplingForLog(logBlock.name);

    await session.equipBestToolForBlock(logBlock);
    this.statusText = `Рублю ${logBlock.name}`;
    await bot.dig(logBlock);
    this.incStat('logsChopped', 1);
    session.recordMetric('blocksMined', 1);

    if (this.settings.replantSaplings && isBaseLog && groundBlock) {
      const sapling = bot.inventory.items().find((i) => i.name === saplingName || i.name.endsWith('_sapling') || i.name === 'sapling');
      if (sapling) {
        try {
          await bot.equip(sapling, 'hand');
          await bot.placeBlock(groundBlock, new Vec3(0, 1, 0));
          this.incStat('saplingsPlanted', 1);
        } catch {
          // Игнорируем если ствол ещё над точкой
        }
      }
    }
  }
}

module.exports = { TreeChopperModule };
