'use strict';

const { BaseModule } = require('../../core/BaseModule');

const ARMOR_SLOTS = ['head', 'torso', 'legs', 'feet'];

class AutoArmorModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_armor',
      name: 'Auto Armor Manager',
      category: 'survival',
      icon: '🦺',
      description: 'Автоматически оценивает броню с учётом материала (Незерит/Алмаз) и зачарований (Защита/Починка) и надевает лучший комплект.',
      priority: 90,
      tickIntervalMs: 1200,
      defaultEnabled: true,
      schema: [
        { key: 'preserveElytra', label: 'Не снимать Элитры', type: 'boolean', default: true },
        { key: 'minScoreDelta', label: 'Порог замены (разница очков)', type: 'number', default: 0.5, min: 0.1, max: 5, step: 0.5 }
      ]
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const items = bot.inventory.items();
    let equippedCount = 0;

    for (const slotName of ARMOR_SLOTS) {
      const slotIdx = session.compat.getEquipmentSlot(bot, slotName);
      const current = bot.inventory.slots[slotIdx];

      if (slotName === 'torso' && this.settings.preserveElytra && current?.name === 'elytra') {
        continue;
      }

      const currentScore = session.compat.scoreArmor(current, slotName);
      let bestItem = null;
      let bestScore = currentScore;

      for (const item of items) {
        const s = session.compat.scoreArmor(item, slotName);
        if (s > bestScore + this.settings.minScoreDelta) {
          bestScore = s;
          bestItem = item;
        }
      }

      if (bestItem) {
        await bot.equip(bestItem, slotName);
        this.incStat('upgrades', 1);
        equippedCount++;
        session.log('info', `[AutoArmor] Надет ${bestItem.displayName || bestItem.name} (${slotName})`);
      }
    }

    const worn = ARMOR_SLOTS.filter((s) => !!bot.inventory.slots[session.compat.getEquipmentSlot(bot, s)]).length;
    this.statusText = equippedCount > 0 ? `Обновлено слотов: ${equippedCount}` : `Комплект: ${worn}/4`;
  }
}

module.exports = { AutoArmorModule };
