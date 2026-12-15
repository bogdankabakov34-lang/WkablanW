'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { classifyEntity } = require('../../core/versionCompat');

class XpMendingModule extends BaseModule {
  constructor() {
    super({
      id: 'xp_mending',
      name: 'XP & Mending Auto-Repair',
      category: 'utility',
      icon: '✨',
      description: 'Отслеживает повреждённые инструменты с «Починкой» (Mending) и автоматически берёт их в руку при появлении сфер опыта рядом!',
      priority: 72,
      tickIntervalMs: 500,
      defaultEnabled: true,
      schema: [
        { key: 'repairThresholdPct', label: 'Чинить если прочность <= (%)', type: 'number', default: 75, min: 10, max: 98, step: 5 },
        { key: 'xpSearchRadius', label: 'Радиус сфер опыта', type: 'number', default: 10, min: 3, max: 20, step: 1 }
      ]
    });
  }

  _findDamagedMendingItem(session) {
    const items = session.bot.inventory.items();
    let mostDamaged = null;
    let lowestRatio = 1;

    for (const item of items) {
      if (!item.maxDurability) continue;
      const ench = session.compat.getEnchantments(item);
      if (!ench.mending) continue;

      const rem = session.compat.getRemainingDurability(item);
      if (rem === null) continue;
      const ratio = rem / item.maxDurability;
      if (ratio * 100 <= this.settings.repairThresholdPct && ratio < lowestRatio) {
        lowestRatio = ratio;
        mostDamaged = { item, pct: Math.round(ratio * 100) };
      }
    }
    return mostDamaged;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const damaged = this._findDamagedMendingItem(session);
    if (!damaged) {
      this.statusText = 'Инструменты в норме';
      return;
    }

    const pos = bot.entity.position;
    const hasXpNearby = Object.values(bot.entities).some((e) => {
      if (!e || !e.position) return false;
      return classifyEntity(e) === 'xp' && pos.distanceTo(e.position) <= this.settings.xpSearchRadius;
    });

    if (!hasXpNearby) {
      this.statusText = `Жду XP для ${damaged.item.name} (${damaged.pct}%)`;
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Починка: ${damaged.item.name}`, 3000)) {
      return;
    }

    try {
      await bot.equip(damaged.item, 'hand');
      this.incStat('repairs', 1);
      this.statusText = `Чиню ${damaged.item.name} (${damaged.pct}%)`;
    } finally {
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { XpMendingModule };
