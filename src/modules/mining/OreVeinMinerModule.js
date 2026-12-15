'use strict';

const { BaseModule } = require('../../core/BaseModule');

const ORE_PRIORITY = {
  ancient_debris: 100,
  diamond_ore: 95,
  deepslate_diamond_ore: 95,
  emerald_ore: 90,
  deepslate_emerald_ore: 90,
  gold_ore: 75,
  deepslate_gold_ore: 75,
  nether_gold_ore: 70,
  iron_ore: 65,
  deepslate_iron_ore: 65,
  lapis_ore: 55,
  deepslate_lapis_ore: 55,
  redstone_ore: 50,
  deepslate_redstone_ore: 50,
  nether_quartz_ore: 45,
  quartz_ore: 45,
  copper_ore: 35,
  deepslate_copper_ore: 35,
  coal_ore: 30,
  deepslate_coal_ore: 30
};

class OreVeinMinerModule extends BaseModule {
  constructor() {
    super({
      id: 'ore_vein_miner',
      name: 'Ore Finder & VeinMiner',
      category: 'mining',
      icon: '💎',
      description: 'Ищет ценные руды в радиусе (Алмазы, Древние обломки, Изумруды, Железо, Золото — обычные и сланцевые) и выкапывает всю жилу целиком.',
      priority: 44,
      tickIntervalMs: 350,
      defaultEnabled: false,
      schema: [
        { key: 'scanRadius', label: 'Радиус поиска руд', type: 'number', default: 24, min: 6, max: 64, step: 2 },
        { key: 'targetOres', label: 'Целевые руды (подстроки)', type: 'list', default: ['ancient_debris', 'diamond', 'emerald', 'gold', 'iron', 'lapis', 'redstone', 'coal'] },
        { key: 'preferFortune', label: 'Кирка с Удачей (Fortune)', type: 'boolean', default: true },
        { key: 'avoidLava', label: 'Не копать руду рядом с лавой', type: 'boolean', default: true },
        { key: 'pauseWhenFull', label: 'Пауза при полном инвентаре', type: 'boolean', default: true }
      ]
    });
    this._currentOrePos = null;
  }

  _matchesTargetOre(blockName) {
    if (!blockName) return false;
    return this.settings.targetOres.some((kw) => blockName.includes(kw));
  }

  _findBestOre(session) {
    const bot = session.bot;
    if (typeof bot.findBlocks !== 'function') return null;

    const mcBlocks = session.compat.mcData?.blocksByName || {};
    const ids = [];
    for (const [name, info] of Object.entries(mcBlocks)) {
      if (session.compat.isOreBlock(name) && this._matchesTargetOre(name)) {
        ids.push(info.id);
      }
    }
    if (!ids.length) return null;

    const found = bot.findBlocks({
      matching: ids,
      maxDistance: this.settings.scanRadius,
      count: 16
    });
    if (!found.length) return null;

    const botPos = bot.entity.position;
    let bestBlock = null;
    let bestScore = -Infinity;

    for (const pos of found) {
      const blk = bot.blockAt(pos);
      if (!blk) continue;
      if (this.settings.avoidLava) {
        const up = bot.blockAt(pos.offset(0, 1, 0));
        const down = bot.blockAt(pos.offset(0, -1, 0));
        if (up?.name?.includes('lava') || down?.name?.includes('lava')) continue;
      }
      const dist = botPos.distanceTo(pos);
      const prio = ORE_PRIORITY[blk.name] || 20;
      const score = prio * 2 - dist * 1.5;
      if (score > bestScore) {
        bestScore = score;
        bestBlock = blk;
      }
    }
    return bestBlock;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    if (this.settings.pauseWhenFull && session.getInventoryFillRatio() >= 0.92) {
      this.statusText = 'Инвентарь полон';
      session.coordinator.release(this.id);
      return;
    }

    const oreBlock = this._findBestOre(session);
    if (!oreBlock) {
      this._currentOrePos = null;
      this.statusText = `Руда не найдена (R=${this.settings.scanRadius})`;
      session.coordinator.release(this.id);
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Добыча руды: ${oreBlock.name}`, 10000)) {
      this.statusText = 'Ожидание очереди';
      return;
    }

    const dist = bot.entity.position.distanceTo(oreBlock.position);
    if (dist > 4.2) {
      this.statusText = `Иду к ${oreBlock.name} (${dist.toFixed(1)}м)`;
      if (session.moveNear) session.moveNear(oreBlock.position, 2.5);
      return;
    }

    if (session.stopPathfinding) session.stopPathfinding();
    await session.equipBestToolForBlock(oreBlock, { preferFortune: this.settings.preferFortune });
    this.statusText = `Копаю жилу: ${oreBlock.name}`;
    await bot.dig(oreBlock);
    this.incStat('oresMined', 1);
    session.recordMetric('blocksMined', 1);
    session.recordMetric('oresMined', 1);
  }
}

module.exports = { OreVeinMinerModule };
