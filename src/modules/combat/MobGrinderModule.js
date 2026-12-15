'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');
const { classifyEntity } = require('../../core/versionCompat');

class MobGrinderModule extends BaseModule {
  constructor() {
    super({
      id: 'mob_grinder',
      name: 'Mob Farm Grinder',
      category: 'combat',
      icon: '💀',
      description: 'AFK-фарм на моб-фермах и спавнерах: держит позицию у камеры убийства, бьёт мечом с Добычей, собирает опыт и чистит камеру.',
      priority: 75,
      tickIntervalMs: 250,
      defaultEnabled: false,
      schema: [
        { key: 'anchorEnabled', label: 'Держаться точки фарма', type: 'boolean', default: true },
        { key: 'anchorX', label: 'Точка X (0 = текущая)', type: 'number', default: 0, min: -30000000, max: 30000000, step: 1 },
        { key: 'anchorY', label: 'Точка Y (0 = текущая)', type: 'number', default: 0, min: -64, max: 320, step: 1 },
        { key: 'anchorZ', label: 'Точка Z (0 = текущая)', type: 'number', default: 0, min: -30000000, max: 30000000, step: 1 },
        { key: 'reach', label: 'Радиус камеры убийства', type: 'number', default: 4.2, min: 2, max: 6, step: 0.2 },
        { key: 'sweepIntervalMs', label: 'Интервал ударов (мс)', type: 'number', default: 700, min: 250, max: 2500, step: 50 },
        { key: 'preferLooting', label: 'Использовать меч с Добычей', type: 'boolean', default: true },
        { key: 'waitForBatch', label: 'Копить мобов перед ударом (мин. кол-во)', type: 'number', default: 1, min: 1, max: 25, step: 1 }
      ]
    });
    this._anchor = null;
    this._lastSweepAt = 0;
  }

  onEnable(session) {
    if (this.settings.anchorX || this.settings.anchorY || this.settings.anchorZ) {
      this._anchor = new Vec3(this.settings.anchorX, this.settings.anchorY, this.settings.anchorZ);
    } else if (session?.bot?.entity?.position) {
      this._anchor = session.bot.entity.position.floored();
      this.settings.anchorX = this._anchor.x;
      this.settings.anchorY = this._anchor.y;
      this.settings.anchorZ = this._anchor.z;
    }
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    if (!session.coordinator.acquire(this.id, this.priority, 'Фарм на моб-ферме', 6000)) {
      this.statusText = 'Пауза (другой приоритет)';
      return;
    }

    // Возврат на якорную точку
    if (this.settings.anchorEnabled && this._anchor) {
      const distAnchor = bot.entity.position.distanceTo(this._anchor);
      if (distAnchor > 2.2 && session.moveNear) {
        this.statusText = `Возврат на точку (${distAnchor.toFixed(1)}м)`;
        session.moveNear(this._anchor, 1);
        return;
      }
    }

    // Собираем всех мобов в камере убийства
    const targets = Object.values(bot.entities).filter((e) => {
      if (!e || e === bot.entity || !e.position) return false;
      const t = classifyEntity(e);
      if (t !== 'hostile' && t !== 'boss') return false;
      return bot.entity.position.distanceTo(e.position) <= this.settings.reach;
    });

    if (targets.length < this.settings.waitForBatch) {
      this.statusText = `Ожидание мобов (${targets.length}/${this.settings.waitForBatch})`;
      session.coordinator.release(this.id);
      return;
    }

    // Берём лучший меч с Добычей (Looting)
    const swords = bot.inventory.items().filter((i) => i.name.endsWith('_sword'));
    if (swords.length) {
      swords.sort((a, b) =>
        session.compat.scoreWeapon(b, targets[0].name, this.settings.preferLooting) -
        session.compat.scoreWeapon(a, targets[0].name, this.settings.preferLooting)
      );
      if (!bot.heldItem || bot.heldItem.slot !== swords[0].slot) {
        await bot.equip(swords[0], 'hand');
      }
    }

    const now = Date.now();
    if (now - this._lastSweepAt >= this.settings.sweepIntervalMs) {
      const target = targets[0];
      await bot.lookAt(target.position.offset(0, (target.height || 1.5) * 0.5, 0), true);
      bot.attack(target);
      this._lastSweepAt = now;
      this.incStat('sweeps', 1);
      session.recordMetric('hits', 1);
      this.statusText = `Зачистка камеры (${targets.length} мобов)`;
    }
  }
}

module.exports = { MobGrinderModule };
