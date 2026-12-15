'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { classifyEntity } = require('../../core/versionCompat');

class AutoLootModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_loot',
      name: 'Auto Loot & XP Magnet',
      category: 'logistics',
      icon: '🧲',
      description: 'Автоматически подбирает выпавший лут и сферы опыта в радиусе. Умеет работать по белому и чёрному списку предметов.',
      priority: 55,
      tickIntervalMs: 400,
      defaultEnabled: true,
      schema: [
        { key: 'radius', label: 'Радиус подбора', type: 'number', default: 14, min: 3, max: 32, step: 1 },
        { key: 'collectItems', label: 'Подбирать предметы', type: 'boolean', default: true },
        { key: 'collectXp', label: 'Подбирать сферы опыта (XP)', type: 'boolean', default: true },
        { key: 'ignoreFullInventory', label: 'Не собирать предметы при полном инвентаре', type: 'boolean', default: true }
      ]
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const full = this.settings.ignoreFullInventory && session.getInventoryFillRatio() >= 0.96;
    const pos = bot.entity.position;

    let nearest = null;
    let nearestDist = Infinity;

    for (const e of Object.values(bot.entities)) {
      if (!e || e === bot.entity || !e.position) continue;
      const type = classifyEntity(e);
      if (type === 'item' && (!this.settings.collectItems || full)) continue;
      if (type === 'xp' && !this.settings.collectXp) continue;
      if (type !== 'item' && type !== 'xp') continue;

      const d = pos.distanceTo(e.position);
      if (d <= this.settings.radius && d < nearestDist && d > 1.1) {
        nearestDist = d;
        nearest = e;
      }
    }

    if (!nearest) {
      this.statusText = full ? 'Инвентарь полон' : 'Поиск лута...';
      session.coordinator.release(this.id);
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, 'Подбор лута/XP', 5000)) {
      return;
    }

    const label = classifyEntity(nearest) === 'xp' ? 'XP' : 'лут';
    this.statusText = `Собираю ${label} (${nearestDist.toFixed(1)}м)`;
    if (session.moveNear) {
      session.moveNear(nearest.position, 0.7);
    }
    this.incStat('pickups', 1);
  }
}

module.exports = { AutoLootModule };
