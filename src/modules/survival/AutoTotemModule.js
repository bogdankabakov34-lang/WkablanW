'use strict';

const { BaseModule } = require('../../core/BaseModule');

class AutoTotemModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_totem',
      name: 'Auto Totem & Offhand',
      category: 'survival',
      icon: '🔱',
      description: 'Мгновенно держит Тотем бессмертия в левой руке (или резервный предмет: щит, золотые яблоки, факелы).',
      priority: 97,
      tickIntervalMs: 200,
      defaultEnabled: true,
      schema: [
        { key: 'fallbackItem', label: 'Если нет тотема, брать', type: 'select', default: 'shield', options: [
          { value: 'shield', label: 'Щит (Shield)' },
          { value: 'golden_apple', label: 'Золотое яблоко' },
          { value: 'torch', label: 'Факелы (для шахты)' },
          { value: 'none', label: 'Ничего' }
        ] },
        { key: 'strictHealthOnly', label: 'Тотем только при HP <=', type: 'number', default: 20, min: 4, max: 20, step: 1 }
      ]
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const offSlot = session.compat.getEquipmentSlot(bot, 'off-hand');
    const currentOffhand = bot.inventory.slots[offSlot];
    const items = bot.inventory.items();

    const wantTotem = (bot.health ?? 20) <= this.settings.strictHealthOnly;
    const totem = items.find((i) => session.compat.isTotem(i));

    if (wantTotem && totem) {
      if (!session.compat.isTotem(currentOffhand)) {
        await bot.equip(totem, 'off-hand');
        this.incStat('totemsEquipped', 1);
        session.log('info', '[AutoTotem] Экипирован Тотем бессмертия в левую руку');
      }
      const totalTotems = items.filter((i) => session.compat.isTotem(i)).length + (session.compat.isTotem(currentOffhand) ? 1 : 0);
      this.statusText = `Тотем активен (запас: ${totalTotems})`;
      return;
    }

    if (this.settings.fallbackItem !== 'none') {
      if (!currentOffhand || currentOffhand.name !== this.settings.fallbackItem) {
        const fb = items.find((i) => i.name === this.settings.fallbackItem);
        if (fb) {
          await bot.equip(fb, 'off-hand');
          this.statusText = `В левой руке: ${fb.name}`;
          return;
        }
      } else {
        this.statusText = `В левой руке: ${currentOffhand.name}`;
        return;
      }
    }

    this.statusText = 'Нет тотемов';
  }
}

module.exports = { AutoTotemModule };
