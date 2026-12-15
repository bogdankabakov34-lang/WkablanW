'use strict';

const { BaseModule } = require('../../core/BaseModule');

class AutoFisherModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_fisher',
      name: 'AFK Auto Fisher',
      category: 'farming',
      icon: '🎣',
      description: 'Автоматическая рыбалка на всех версиях 1.12–1.21+: выбирает лучшую удочку (Везучий рыбак / Приманка), находит воду, ловит рыбу и сокровища.',
      priority: 46,
      tickIntervalMs: 600,
      defaultEnabled: false,
      schema: [
        { key: 'preferEnchantedRod', label: 'Лучшая зачарованная удочка', type: 'boolean', default: true },
        { key: 'minRodDurability', label: 'Защита удочки (мин. прочность)', type: 'number', default: 5, min: 0, max: 30, step: 1 },
        { key: 'recastDelayMs', label: 'Пауза перед перебросом (мс)', type: 'number', default: 450, min: 100, max: 2000, step: 50 },
        { key: 'maxCastTimeoutMs', label: 'Таймаут ожидания клёва (мс)', type: 'number', default: 35000, min: 15000, max: 60000, step: 5000 }
      ]
    });
    this._fishing = false;
  }

  _findBestRod(session) {
    const rods = session.bot.inventory.items().filter((i) => i.name === 'fishing_rod');
    if (!rods.length) return null;

    const scored = rods
      .filter((r) => {
        const rem = session.compat.getRemainingDurability(r);
        return rem === null || rem > this.settings.minRodDurability;
      })
      .map((r) => {
        const ench = session.compat.getEnchantments(r);
        let score = 1;
        if (this.settings.preferEnchantedRod) {
          score += (ench.luck_of_the_sea || 0) * 5 + (ench.lure || 0) * 4 + (ench.mending ? 6 : 0) + (ench.unbreaking || 0);
        }
        return { item: r, score };
      })
      .sort((a, b) => b.score - a.score);

    return scored[0]?.item || null;
  }

  _findWaterBlock(bot) {
    if (typeof bot.findBlock !== 'function') return null;
    return bot.findBlock({
      matching: (blk) => blk && (blk.name === 'water' || blk.name === 'flowing_water'),
      maxDistance: 12
    });
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity || this._fishing) return;

    const rod = this._findBestRod(session);
    if (!rod) {
      this.statusText = 'Нет подходящей удочки!';
      return;
    }

    const water = this._findWaterBlock(bot);
    if (!water) {
      this.statusText = 'Вода не найдена рядом (R=12)';
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, 'Рыбалка', this.settings.maxCastTimeoutMs + 5000)) {
      return;
    }

    this._fishing = true;
    try {
      const dist = bot.entity.position.distanceTo(water.position);
      if (dist > 4.5 && session.moveNear) {
        this.statusText = `Подход к воде (${dist.toFixed(1)}м)`;
        session.moveNear(water.position, 3);
        return;
      }

      if (session.stopPathfinding) session.stopPathfinding();
      await bot.equip(rod, 'hand');
      await bot.lookAt(water.position.offset(0.5, 0.8, 0.5), true);
      this.statusText = 'Забросил поплавок — жду клёв...';

      // Используем встроенный bot.fish() с защитным таймаутом
      await Promise.race([
        bot.fish(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('fish_timeout')), this.settings.maxCastTimeoutMs))
      ]);

      this.incStat('catches', 1);
      session.recordMetric('fishCaught', 1);
      this.statusText = `Улов #${this.stats.catches}! Переброс...`;
      await new Promise((r) => setTimeout(r, this.settings.recastDelayMs));
    } catch (err) {
      if (err.message === 'fish_timeout') {
        try { bot.activateItem(); } catch {}
        this.statusText = 'Таймаут клёва — перезаброс';
      } else {
        this.statusText = `Рыбалка прервана: ${err.message}`;
      }
    } finally {
      this._fishing = false;
      session.coordinator.release(this.id);
    }
  }

  onDisable(session) {
    if (this._fishing) {
      try { session.bot?.activateItem(); } catch {}
      this._fishing = false;
    }
  }
}

module.exports = { AutoFisherModule };
