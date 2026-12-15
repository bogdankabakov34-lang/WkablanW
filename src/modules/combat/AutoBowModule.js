'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { classifyEntity, RANGED_THREATS, BOSS_MOBS } = require('../../core/versionCompat');

class AutoBowModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_bow',
      name: 'Auto Bow / Ranged',
      category: 'combat',
      icon: '🏹',
      description: 'Дальний PvE-бой из лука или арбалета с баллистической поправкой по высоте. Идеально против гастов, ифритов, фантомов и боссов.',
      priority: 82,
      tickIntervalMs: 350,
      defaultEnabled: false,
      schema: [
        { key: 'minRange', label: 'Мин. дистанция выстрела', type: 'number', default: 5, min: 3, max: 16, step: 1 },
        { key: 'maxRange', label: 'Макс. дистанция выстрела', type: 'number', default: 28, min: 8, max: 48, step: 1 },
        { key: 'priorityFlying', label: 'Приоритет летающим/стрелкам', type: 'boolean', default: true },
        { key: 'chargeMs', label: 'Время натяжения лука (мс)', type: 'number', default: 1050, min: 500, max: 1600, step: 50 }
      ]
    });
    this._charging = false;
  }

  _hasArrows(bot) {
    return bot.inventory.items().some((i) => i.name === 'arrow' || i.name === 'spectral_arrow' || i.name === 'tipped_arrow');
  }

  _findTarget(bot) {
    const pos = bot.entity.position;
    let best = null;
    let bestScore = Infinity;

    for (const e of Object.values(bot.entities)) {
      if (!e || e === bot.entity || !e.position) continue;
      const t = classifyEntity(e);
      if (t !== 'hostile' && t !== 'boss') continue;
      const dist = pos.distanceTo(e.position);
      if (dist < this.settings.minRange || dist > this.settings.maxRange) continue;

      const name = String(e.name || '').toLowerCase();
      let score = dist;
      if (this.settings.priorityFlying && (RANGED_THREATS.has(name) || name === 'phantom' || BOSS_MOBS.has(name))) {
        score -= 12;
      }
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity || this._charging) return;

    const bow = bot.inventory.items().find((i) => i.name === 'bow' || i.name === 'crossbow');
    if (!bow || !this._hasArrows(bot)) {
      this.statusText = bow ? 'Нет стрел' : 'Нет лука/арбалета';
      return;
    }

    const target = this._findTarget(bot);
    if (!target) {
      this.statusText = 'Нет дальних целей';
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Стрельба: ${target.name}`, 3000)) {
      return;
    }

    this._charging = true;
    try {
      await bot.equip(bow, 'hand');
      const dist = bot.entity.position.distanceTo(target.position);
      // Простая баллистическая поправка на гравитацию стрелы
      const gravityDrop = 0.006 * dist * dist + 0.05 * dist;
      const aimPos = target.position.offset(0, (target.height || 1.6) * 0.65 + gravityDrop, 0);

      this.statusText = `Выстрел по ${target.name} (${dist.toFixed(1)}м)`;
      await bot.lookAt(aimPos, true);
      bot.activateItem();

      await new Promise((r) => setTimeout(r, this.settings.chargeMs));

      if (target.isValid !== false && target.position) {
        const d2 = bot.entity.position.distanceTo(target.position);
        const drop2 = 0.006 * d2 * d2 + 0.05 * d2;
        await bot.lookAt(target.position.offset(0, (target.height || 1.6) * 0.65 + drop2, 0), true);
      }
      bot.deactivateItem();
      this.incStat('shots', 1);
      session.recordMetric('hits', 1);
    } finally {
      this._charging = false;
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { AutoBowModule };
