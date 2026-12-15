'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

class AutoDepositModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_deposit',
      name: 'Auto Chest Storage',
      category: 'logistics',
      icon: '📦',
      description: 'При заполнении инвентаря сам идёт к ближайшему сундуку/бочке (или на точку Storage), складывает добычу и сохраняет экипировку, инструменты и еду.',
      priority: 65,
      tickIntervalMs: 1200,
      defaultEnabled: false,
      schema: [
        { key: 'fillThresholdPct', label: 'Разгружать при заполнении (%)', type: 'number', default: 80, min: 30, max: 98, step: 5 },
        { key: 'chestSearchRadius', label: 'Радиус поиска сундуков', type: 'number', default: 28, min: 6, max: 64, step: 2 },
        { key: 'useStorageWaypoint', label: 'Идти к точке Storage если сундук далеко', type: 'boolean', default: true },
        { key: 'keepFoodStacks', label: 'Оставлять стаков еды', type: 'number', default: 1, min: 0, max: 4, step: 1 },
        { key: 'keepItems', label: 'Не выкладывать (подстроки)', type: 'list', default: ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'bow', 'crossbow', 'arrow', 'shield', 'totem', 'torch', 'fishing_rod', 'shears', 'water_bucket', 'golden_apple', 'potion', 'elytra', 'firework'] }
      ]
    });
    this._depositing = false;
  }

  _isProtected(session, item, keptFoodRef) {
    const n = item.name;
    if (this.settings.keepItems.some((kw) => n.includes(kw))) return true;
    if (session.compat.scoreArmor(item, 'head') || session.compat.scoreArmor(item, 'torso') ||
        session.compat.scoreArmor(item, 'legs') || session.compat.scoreArmor(item, 'feet')) {
      return true;
    }
    if (session.compat.scoreFood(item) > 2 && keptFoodRef.count < this.settings.keepFoodStacks) {
      keptFoodRef.count++;
      return true;
    }
    return false;
  }

  _findNearestContainer(session) {
    const bot = session.bot;
    if (typeof bot.findBlock !== 'function') return null;
    return bot.findBlock({
      matching: (blk) => blk && session.compat.isStorageContainer(blk.name),
      maxDistance: this.settings.chestSearchRadius
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity || this._depositing) return;

    const fillPct = Math.round(session.getInventoryFillRatio() * 100);
    if (fillPct < this.settings.fillThresholdPct) {
      this.statusText = `Инвентарь ${fillPct}% / ${this.settings.fillThresholdPct}%`;
      return;
    }

    const storageWp = session.getWaypoint?.('storage') || session.getWaypoint?.('Storage');
    let containerBlock = this._findNearestContainer(session);

    if (!containerBlock && this.settings.useStorageWaypoint && storageWp && session.moveNear) {
      if (!session.coordinator.acquire(this.id, this.priority, 'Иду на склад (Storage)', 15000)) return;
      this.statusText = `Иду на точку Storage (${storageWp.x}, ${storageWp.y}, ${storageWp.z})`;
      session.moveNear(new Vec3(storageWp.x, storageWp.y, storageWp.z), 3);
      return;
    }

    if (!containerBlock) {
      this.statusText = `Сундуки не найдены (заполнено ${fillPct}%)`;
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, 'Разгрузка в сундук', 15000)) {
      return;
    }

    const dist = bot.entity.position.distanceTo(containerBlock.position);
    if (dist > 4.0) {
      this.statusText = `Иду к сундуку (${dist.toFixed(1)}м)`;
      if (session.moveNear) session.moveNear(containerBlock.position, 2.2);
      return;
    }

    this._depositing = true;
    try {
      if (session.stopPathfinding) session.stopPathfinding();
      this.statusText = 'Открываю сундук...';
      const chest = await bot.openContainer(containerBlock);
      const keptFood = { count: 0 };
      let depositedTotal = 0;

      for (const item of bot.inventory.items()) {
        if (this._isProtected(session, item, keptFood)) continue;
        try {
          await chest.deposit(item.type, item.metadata, item.count);
          depositedTotal += item.count;
          this.incStat('itemsStored', item.count);
          session.recordMetric('itemsStored', item.count);
        } catch {
          // Сундук заполнен
          break;
        }
      }

      chest.close();
      this.incStat('trips', 1);
      this.statusText = `Сложено предметов: ${depositedTotal}`;
      session.log('info', `[AutoDeposit] Разгружено ${depositedTotal} предм. в ${containerBlock.name}`);
    } finally {
      this._depositing = false;
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { AutoDepositModule };
