'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

const CROP_BLOCK_NAMES = [
  'wheat', 'carrots', 'potatoes', 'beetroots', 'nether_wart',
  'sugar_cane', 'reeds', 'bamboo', 'melon', 'melon_block', 'pumpkin',
  'sweet_berry_bush', 'cocoa'
];

class CropFarmerModule extends BaseModule {
  constructor() {
    super({
      id: 'crop_farmer',
      name: 'Auto Crop Farmer',
      category: 'farming',
      icon: '🌾',
      description: 'Собирает зрелый урожай (пшеница, морковь, картофель, свёкла, нарост, тростник, тыквы, арбузы, ягоды), сам засаживает грядки и может ускорять рост костной мукой!',
      priority: 45,
      tickIntervalMs: 350,
      defaultEnabled: false,
      schema: [
        { key: 'radius', label: 'Радиус фермы', type: 'number', default: 20, min: 4, max: 48, step: 2 },
        { key: 'replant', label: 'Авто-пересадка семян', type: 'boolean', default: true },
        { key: 'useBoneMeal', label: 'Турбо-ускорение костной мукой', type: 'boolean', default: false },
        { key: 'crops', label: 'Целевые культуры', type: 'list', default: ['wheat', 'carrots', 'potatoes', 'beetroots', 'nether_wart', 'sugar_cane', 'melon', 'pumpkin', 'sweet_berry_bush'] }
      ]
    });
  }

  _findCropBlocks(session) {
    const bot = session.bot;
    if (typeof bot.findBlocks !== 'function') return [];

    const mcBlocks = session.compat.mcData?.blocksByName || {};
    const ids = [];
    for (const name of CROP_BLOCK_NAMES) {
      if (mcBlocks[name]) ids.push(mcBlocks[name].id);
    }
    if (!ids.length) return [];

    return bot.findBlocks({
      matching: ids,
      maxDistance: this.settings.radius,
      count: 64
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    if (session.getInventoryFillRatio() >= 0.95) {
      this.statusText = 'Инвентарь полон — жду разгрузку';
      session.coordinator.release(this.id);
      return;
    }

    const positions = this._findCropBlocks(session);
    if (!positions.length) {
      this.statusText = `Урожай не найден (R=${this.settings.radius})`;
      session.coordinator.release(this.id);
      return;
    }

    let matureTarget = null;
    let immatureTarget = null;
    const botPos = bot.entity.position;

    for (const pos of positions) {
      const blk = bot.blockAt(pos);
      if (!blk) continue;
      const info = session.compat.getCropInfo(blk);
      if (!info) continue;

      const cropAllowed = this.settings.crops.some((c) => info.crop.includes(c) || blk.name.includes(c));
      if (!cropAllowed) continue;

      // Для тростника и бамбука оставляем самый нижний блок, чтобы рос дальше!
      if (info.leaveBottom) {
        const below = bot.blockAt(pos.offset(0, -1, 0));
        if (!below || below.name !== blk.name) continue;
      }

      if (info.mature) {
        if (!matureTarget || botPos.distanceTo(pos) < botPos.distanceTo(matureTarget.block.position)) {
          matureTarget = { block: blk, info };
        }
      } else if (this.settings.useBoneMeal) {
        if (!immatureTarget || botPos.distanceTo(pos) < botPos.distanceTo(immatureTarget.block.position)) {
          immatureTarget = { block: blk, info };
        }
      }
    }

    // Приоритет 1: Сбор созревшего урожая
    if (matureTarget) {
      const { block, info } = matureTarget;
      if (!session.coordinator.acquire(this.id, this.priority, `Сбор: ${info.crop}`, 7000)) return;

      const dist = botPos.distanceTo(block.position);
      if (dist > 4.0) {
        this.statusText = `Иду к ${info.crop} (${dist.toFixed(1)}м)`;
        if (session.moveNear) session.moveNear(block.position, 2.5);
        return;
      }

      if (session.stopPathfinding) session.stopPathfinding();

      if (info.rightClickHarvest) {
        await bot.activateBlock(block);
      } else {
        await bot.dig(block);
      }

      this.incStat('harvested', 1);
      session.recordMetric('cropsHarvested', 1);
      this.statusText = `Собран урожай: ${info.crop}`;

      // Авто-посев обратно на грядку
      if (this.settings.replant && info.replant && info.seed) {
        const soil = bot.blockAt(block.position.offset(0, -1, 0));
        const seedItem = bot.inventory.items().find((i) => i.name === info.seed);
        if (soil && seedItem && (soil.name === 'farmland' || soil.name === 'soul_sand')) {
          try {
            await bot.equip(seedItem, 'hand');
            await bot.placeBlock(soil, new Vec3(0, 1, 0));
            this.incStat('replanted', 1);
          } catch {
            // Иногда семя ещё подбирается
          }
        }
      }
      return;
    }

    // Приоритет 2: Турбо-ускорение костной мукой
    if (immatureTarget && this.settings.useBoneMeal) {
      const boneMeal = bot.inventory.items().find((i) => session.compat.isBoneMeal(i));
      if (boneMeal) {
        if (!session.coordinator.acquire(this.id, this.priority, 'Удобрение костной мукой', 5000)) return;
        const dist = botPos.distanceTo(immatureTarget.block.position);
        if (dist > 4.0) {
          this.statusText = `К грядке для костной муки (${dist.toFixed(1)}м)`;
          if (session.moveNear) session.moveNear(immatureTarget.block.position, 2.5);
          return;
        }
        await bot.equip(boneMeal, 'hand');
        await bot.activateBlock(immatureTarget.block);
        this.incStat('bonemealUsed', 1);
        this.statusText = `Ускоряю ${immatureTarget.info.crop} костной мукой!`;
        return;
      }
    }

    this.statusText = 'Жду созревания культур...';
    session.coordinator.release(this.id);
  }
}

module.exports = { CropFarmerModule };
