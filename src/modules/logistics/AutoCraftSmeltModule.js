'use strict';

const { BaseModule } = require('../../core/BaseModule');

const COMPACT_RECIPES = [
  { ingredient: 'coal', output: 'coal_block' },
  { ingredient: 'iron_ingot', output: 'iron_block' },
  { ingredient: 'raw_iron', output: 'raw_iron_block' },
  { ingredient: 'gold_ingot', output: 'gold_block' },
  { ingredient: 'raw_gold', output: 'raw_gold_block' },
  { ingredient: 'copper_ingot', output: 'copper_block' },
  { ingredient: 'raw_copper', output: 'raw_copper_block' },
  { ingredient: 'diamond', output: 'diamond_block' },
  { ingredient: 'emerald', output: 'emerald_block' },
  { ingredient: 'redstone', output: 'redstone_block' },
  { ingredient: 'lapis_lazuli', output: 'lapis_block' },
  { ingredient: 'wheat', output: 'hay_block' },
  { ingredient: 'bone_meal', output: 'bone_block' },
  { ingredient: 'slime_ball', output: 'slime_block' },
  { ingredient: 'gold_nugget', output: 'gold_ingot' },
  { ingredient: 'iron_nugget', output: 'iron_ingot' }
];

const SMELTABLE_ITEMS = new Set([
  'raw_iron', 'iron_ore', 'deepslate_iron_ore',
  'raw_gold', 'gold_ore', 'deepslate_gold_ore',
  'raw_copper', 'copper_ore', 'deepslate_copper_ore',
  'ancient_debris', 'sand', 'cobblestone',
  'beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon', 'potato'
]);

const FUELS = new Set(['coal', 'charcoal', 'coal_block', 'blaze_rod', 'dried_kelp_block', 'oak_planks', 'spruce_planks', 'birch_planks']);

class AutoCraftSmeltModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_craft_smelt',
      name: 'Auto Compact Craft & Smelt',
      category: 'logistics',
      icon: '🔥',
      description: 'Упаковывает ресурсы в блоки (в 9 раз больше места в инвентаре!) на верстаке и автоматически загружает/забирает переплавку из печей.',
      priority: 60,
      tickIntervalMs: 2000,
      defaultEnabled: false,
      schema: [
        { key: 'autoCompact', label: 'Сжимать ресурсы в блоки (9x)', type: 'boolean', default: true },
        { key: 'autoSmelt', label: 'Авто-переплавка в печах рядом', type: 'boolean', default: true },
        { key: 'searchRadius', label: 'Радиус поиска верстака/печи', type: 'number', default: 16, min: 4, max: 32, step: 2 }
      ]
    });
    this._busy = false;
  }

  async _tryCompactCraft(session) {
    const bot = session.bot;
    const mcItems = session.compat.mcData?.itemsByName || {};

    for (const pair of COMPACT_RECIPES) {
      const ingItem = mcItems[pair.ingredient];
      const outItem = mcItems[pair.output];
      if (!ingItem || !outItem) continue;

      const count = bot.inventory.count(ingItem.id, null);
      if (count < 9) continue;

      const table = bot.findBlock?.({
        matching: (b) => b && b.name === 'crafting_table',
        maxDistance: this.settings.searchRadius
      });
      if (!table) continue;

      const recipes = bot.recipesFor(outItem.id, null, 1, table);
      if (!recipes?.length) continue;

      if (!session.coordinator.acquire(this.id, this.priority, `Крафт: ${pair.output}`, 10000)) return false;

      const dist = bot.entity.position.distanceTo(table.position);
      if (dist > 4.0 && session.moveNear) {
        this.statusText = `Иду к верстаку для ${pair.output}`;
        session.moveNear(table.position, 2);
        return true;
      }

      const times = Math.floor(count / 9);
      this.statusText = `Упаковываю ${pair.output} x${times}`;
      await bot.craft(recipes[0], times, table);
      this.incStat('craftedBlocks', times);
      session.log('info', `[AutoCraft] Сжато ${pair.output} x${times}`);
      session.coordinator.release(this.id);
      return true;
    }
    return false;
  }

  async _tryAutoSmelt(session) {
    const bot = session.bot;
    const furnaceBlock = bot.findBlock?.({
      matching: (b) => b && session.compat.isFurnaceBlock(b.name),
      maxDistance: this.settings.searchRadius
    });
    if (!furnaceBlock) return false;

    const smeltable = bot.inventory.items().find((i) => SMELTABLE_ITEMS.has(i.name));
    const fuel = bot.inventory.items().find((i) => FUELS.has(i.name));
    if (!smeltable && !fuel) return false;

    if (!session.coordinator.acquire(this.id, this.priority, 'Переплавка в печи', 10000)) return false;

    const dist = bot.entity.position.distanceTo(furnaceBlock.position);
    if (dist > 4.0 && session.moveNear) {
      this.statusText = `Иду к печи (${dist.toFixed(1)}м)`;
      session.moveNear(furnaceBlock.position, 2);
      return true;
    }

    try {
      const furnace = await bot.openFurnace(furnaceBlock);
      if (furnace.outputItem()) {
        const out = furnace.outputItem();
        await furnace.takeOutput();
        this.incStat('smeltedCollected', out.count);
      }
      if (fuel && !furnace.fuelItem()) {
        await furnace.putFuel(fuel.type, null, Math.min(fuel.count, 16));
      }
      if (smeltable && !furnace.inputItem()) {
        await furnace.putInput(smeltable.type, null, smeltable.count);
        this.statusText = `Загружено в печь: ${smeltable.name} x${smeltable.count}`;
      }
      furnace.close();
    } finally {
      session.coordinator.release(this.id);
    }
    return true;
  }

  async onTick(session) {
    if (!session.bot?.entity || this._busy) return;
    this._busy = true;
    try {
      if (this.settings.autoCompact) {
        const didCraft = await this._tryCompactCraft(session);
        if (didCraft) return;
      }
      if (this.settings.autoSmelt) {
        const didSmelt = await this._tryAutoSmelt(session);
        if (didSmelt) return;
      }
      this.statusText = 'Мониторинг ресурсов';
    } finally {
      this._busy = false;
    }
  }
}

module.exports = { AutoCraftSmeltModule };
