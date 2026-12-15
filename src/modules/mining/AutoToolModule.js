'use strict';

const { BaseModule } = require('../../core/BaseModule');

const TOOL_TIERS = {
  netherite: 6,
  diamond: 5,
  golden: 4.5,
  iron: 4,
  stone: 3,
  wooden: 2
};

class AutoToolModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_tool',
      name: 'Smart AutoTool',
      category: 'mining',
      icon: '🛠',
      description: 'Выбирает оптимальный инструмент под любой блок (кирка/топор/лопата/мотыга/ножницы), учитывает Удачу/Шёлковое касание и бережёт прочность.',
      priority: 50,
      tickIntervalMs: 800,
      defaultEnabled: true,
      schema: [
        { key: 'enchantPreference', label: 'Приоритет зачарований', type: 'select', default: 'fortune', options: [
          { value: 'fortune', label: 'Удача (Fortune)' },
          { value: 'silk_touch', label: 'Шёлковое касание (Silk Touch)' },
          { value: 'efficiency', label: 'Максимальная скорость (Efficiency)' }
        ] },
        { key: 'minDurabilityGuard', label: 'Беречь дорогие инструменты (мин. прочность)', type: 'number', default: 15, min: 0, max: 100, step: 5 }
      ]
    });
  }

  /**
   * Подбирает и экипирует лучший инструмент под переданный блок.
   */
  async selectBestTool(session, block, opts = {}) {
    const bot = session.bot;
    if (!bot || !block) return null;

    const items = bot.inventory.items();
    const pref = opts.preferFortune ? 'fortune' : (opts.preferSilk ? 'silk_touch' : this.settings.enchantPreference);

    let bestItem = null;
    let bestScore = -1;

    for (const item of items) {
      // Защита от поломки ценных инструментов
      const remDur = session.compat.getRemainingDurability(item);
      if (remDur !== null && this.settings.minDurabilityGuard > 0 && remDur <= this.settings.minDurabilityGuard) {
        const ench = session.compat.getEnchantments(item);
        const isValuable = item.name.startsWith('diamond_') || item.name.startsWith('netherite_') || Object.keys(ench).length > 0;
        if (isValuable) continue;
      }

      // Проверяем скорость добычи через встроенный API блока
      let digTime = 999999;
      if (typeof block.digTime === 'function') {
        try {
          digTime = block.digTime(item.type, false, false, false, [], {});
        } catch {
          digTime = 5000;
        }
      }

      // Считаем очки скорости + тира + зачарований
      let score = digTime > 0 ? 10000 / digTime : 1;
      for (const [tier, val] of Object.entries(TOOL_TIERS)) {
        if (item.name.startsWith(`${tier}_`)) {
          score += val;
          break;
        }
      }

      const ench = session.compat.getEnchantments(item);
      if (ench.efficiency) score += ench.efficiency * 4;
      if (pref === 'fortune' && ench.fortune) score += ench.fortune * 12;
      if (pref === 'silk_touch' && ench.silk_touch) score += 25;
      if (ench.unbreaking) score += ench.unbreaking * 0.5;

      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (bestItem && (!bot.heldItem || bot.heldItem.slot !== bestItem.slot)) {
      await bot.equip(bestItem, 'hand');
      this.incStat('toolSwaps', 1);
      this.statusText = `Выбран: ${bestItem.name}`;
    }
    return bestItem;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;
    const held = bot.heldItem;
    if (held) {
      const rem = session.compat.getRemainingDurability(held);
      this.statusText = rem !== null
        ? `${held.name} (прочн. ${rem}/${held.maxDurability})`
        : `Готов (${this.settings.enchantPreference})`;
    } else {
      this.statusText = `Готов (${this.settings.enchantPreference})`;
    }
  }
}

module.exports = { AutoToolModule };
