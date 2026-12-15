'use strict';

const { BaseModule } = require('../../core/BaseModule');

class AutoEatModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_eat',
      name: 'Auto Eat & Potions',
      category: 'survival',
      icon: '🍖',
      description: 'Умное автопитание лучшей едой при снижении голода или HP + экстренное золотое яблоко / зелья при критическом здоровье.',
      priority: 95,
      tickIntervalMs: 400,
      defaultEnabled: true,
      schema: [
        { key: 'hungerThreshold', label: 'Есть при голоде <=', type: 'number', default: 16, min: 4, max: 19, step: 1 },
        { key: 'healthThreshold', label: 'Есть при HP <=', type: 'number', default: 15, min: 4, max: 19, step: 1 },
        { key: 'gappleHealth', label: 'Золотое яблоко при HP <=', type: 'number', default: 8, min: 2, max: 16, step: 1 },
        { key: 'useGoldenApple', label: 'Экстренное золотое яблоко', type: 'boolean', default: true },
        { key: 'usePotions', label: 'Пить зелья лечения/огнестойкости', type: 'boolean', default: true }
      ]
    });
    this._eating = false;
  }

  _findBestFood(session, emergency) {
    const items = session.bot.inventory.items();
    if (emergency && this.settings.useGoldenApple) {
      const gapple = items.find((i) => i.name === 'enchanted_golden_apple' || i.name === 'golden_apple');
      if (gapple) return gapple;
    }

    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const score = session.compat.scoreFood(item);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity || this._eating) return;

    const health = bot.health ?? 20;
    const food = bot.food ?? 20;

    const emergency = health <= this.settings.gappleHealth;
    const needsFood = food <= this.settings.hungerThreshold || (health <= this.settings.healthThreshold && food < 20) || emergency;

    if (!needsFood) {
      this.statusText = `Сытость OK (${food}/20, HP ${Math.round(health)})`;
      return;
    }

    // Проверка зелий в экстренной ситуации
    if (emergency && this.settings.usePotions) {
      const potion = bot.inventory.items().find((i) => i.name === 'potion' || i.name === 'splash_potion');
      if (potion && session.coordinator.acquire(this.id, this.priority, 'Зелье лечения', 3000)) {
        this._eating = true;
        try {
          await bot.equip(potion, 'hand');
          if (potion.name === 'splash_potion') {
            await bot.look(bot.entity.yaw, -Math.PI / 2, true);
            bot.activateItem();
          } else {
            await bot.consume();
          }
          this.incStat('potionsUsed', 1);
          this.statusText = 'Выпито зелье!';
          return;
        } finally {
          this._eating = false;
          session.coordinator.release(this.id);
        }
      }
    }

    const bestFood = this._findBestFood(session, emergency);
    if (!bestFood) {
      this.statusText = 'Нет еды в инвентаре!';
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Еда: ${bestFood.name}`, 4000)) {
      return;
    }

    this._eating = true;
    try {
      this.statusText = `Ем ${bestFood.displayName || bestFood.name}...`;
      if (session.stopPathfinding) session.stopPathfinding();
      await bot.equip(bestFood, 'hand');
      await bot.consume();
      this.incStat('mealsEaten', 1);
      session.recordMetric('meals', 1);
      this.statusText = `Съел ${bestFood.name}`;
    } finally {
      this._eating = false;
      session.coordinator.release(this.id);
    }
  }
}

module.exports = { AutoEatModule };
