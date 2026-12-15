'use strict';

const { BaseModule } = require('../../core/BaseModule');

class AutoTrashModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_trash',
      name: 'Auto Trash / Junk Filter',
      category: 'logistics',
      icon: '🗑',
      description: 'Автоматически выбрасывает ненужный хлам из списка (булыжник, земля, гнилая плоть, гравий, андезит), освобождая место под ценный лут.',
      priority: 62,
      tickIntervalMs: 1500,
      defaultEnabled: false,
      schema: [
        { key: 'onlyWhenFullPct', label: 'Выкидывать только при заполнении >= (%)', type: 'number', default: 70, min: 0, max: 98, step: 5 },
        { key: 'trashItems', label: 'Список мусора', type: 'list', default: ['rotten_flesh', 'poisonous_potato', 'dirt', 'cobblestone', 'cobbled_deepslate', 'gravel', 'andesite', 'diorite', 'granite', 'tuff', 'netherrack', 'spider_eye'] }
      ]
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const fillPct = Math.round(session.getInventoryFillRatio() * 100);
    if (fillPct < this.settings.onlyWhenFullPct) {
      this.statusText = `Жду заполнения (${fillPct}%/${this.settings.onlyWhenFullPct}%)`;
      return;
    }

    const junk = bot.inventory.items().find((i) => this.settings.trashItems.includes(i.name));
    if (!junk) {
      this.statusText = 'Мусора нет';
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Выброс: ${junk.name}`, 4000)) return;
    try {
      await bot.tossStack(junk);
      this.incStat('itemsDropped', junk.count);
      this.statusText = `Выброшено: ${junk.name} x${junk.count}`;
    } finally {
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { AutoTrashModule };
