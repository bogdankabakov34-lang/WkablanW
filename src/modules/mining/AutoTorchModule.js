'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

class AutoTorchModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_torch',
      name: 'Auto Torch Placer',
      category: 'mining',
      icon: '🔥',
      description: 'Автоматически расставляет факелы в шахтах и на базе через заданный интервал или при падении освещённости, не давая спавниться мобам.',
      priority: 48,
      tickIntervalMs: 900,
      defaultEnabled: false,
      schema: [
        { key: 'intervalBlocks', label: 'Шаг установки (блоков)', type: 'number', default: 7, min: 3, max: 16, step: 1 },
        { key: 'minLightLevel', label: 'Ставить если свет <=', type: 'number', default: 5, min: 0, max: 12, step: 1 }
      ]
    });
    this._lastTorchPos = null;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const torch = bot.inventory.items().find((i) => i.name === 'torch' || i.name === 'soul_torch');
    if (!torch) {
      this.statusText = 'Закончились факелы';
      return;
    }

    const pos = bot.entity.position.floored();
    const blockAtFeet = bot.blockAt(pos);
    const blockBelow = bot.blockAt(pos.offset(0, -1, 0));

    if (!blockBelow || blockBelow.boundingBox !== 'block') return;
    if (blockAtFeet && blockAtFeet.name !== 'air' && blockAtFeet.name !== 'cave_air') return;

    const distLast = this._lastTorchPos ? pos.distanceTo(this._lastTorchPos) : 999;
    const light = blockAtFeet?.light ?? 15;

    if (distLast < this.settings.intervalBlocks && light > this.settings.minLightLevel) {
      this.statusText = `Свет OK (${light}), запас: ${torch.count}`;
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, 'Установка факела', 2000)) {
      return;
    }

    try {
      await bot.equip(torch, 'hand');
      await bot.placeBlock(blockBelow, new Vec3(0, 1, 0));
      this._lastTorchPos = pos.clone();
      this.incStat('torchesPlaced', 1);
      this.statusText = `Факел установлен (запас: ${Math.max(0, torch.count - 1)})`;
    } catch {
      // Игнорируем случай если блок занят
    } finally {
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { AutoTorchModule };
