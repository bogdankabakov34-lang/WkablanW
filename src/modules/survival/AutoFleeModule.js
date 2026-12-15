'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

class AutoFleeModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_flee',
      name: 'Emergency Safety & Flee',
      category: 'survival',
      icon: '🚨',
      description: 'Экстренная защита: тушение водой при огне/лаве, бегство к безопасной точке Home при критическом HP или авто-выход (AutoLog).',
      priority: 100,
      tickIntervalMs: 250,
      defaultEnabled: true,
      schema: [
        { key: 'criticalHp', label: 'Критическое HP для отступления', type: 'number', default: 6, min: 2, max: 14, step: 1 },
        { key: 'safeHpResume', label: 'Вернуться в строй при HP >=', type: 'number', default: 14, min: 8, max: 20, step: 1 },
        { key: 'mode', label: 'Действие при опасности', type: 'select', default: 'retreat_home', options: [
          { value: 'retreat_home', label: 'Бежать в точку Home' },
          { value: 'run_away', label: 'Отбежать от мобов' },
          { value: 'autolog', label: 'Безопасный выход (AutoLog)' }
        ] },
        { key: 'waterBucketFire', label: 'Тушиться ведром воды', type: 'boolean', default: true },
        { key: 'avoidLava', label: 'Отходить от лавы рядом', type: 'boolean', default: true }
      ]
    });
    this._fleeing = false;
  }

  _isLavaAdjacent(bot) {
    if (!bot.entity?.position || typeof bot.blockAt !== 'function') return false;
    const p = bot.entity.position.floored();
    const offsets = [
      new Vec3(1, 0, 0), new Vec3(-1, 0, 0),
      new Vec3(0, 0, 1), new Vec3(0, 0, -1),
      new Vec3(0, -1, 0)
    ];
    for (const off of offsets) {
      const b = bot.blockAt(p.plus(off));
      if (b && (b.name === 'lava' || b.name === 'flowing_lava')) return true;
    }
    return false;
  }

  async _tryWaterBucket(bot) {
    const bucket = bot.inventory.items().find((i) => i.name === 'water_bucket');
    if (!bucket) return false;
    await bot.equip(bucket, 'hand');
    await bot.look(bot.entity.yaw, -Math.PI / 2, true);
    bot.activateItem();
    setTimeout(() => {
      try { bot.activateItem(); } catch {}
    }, 900);
    return true;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const hp = bot.health ?? 20;
    const onFire = Boolean(bot.entity.onFire) || this._isLavaAdjacent(bot);

    if (onFire && this.settings.waterBucketFire) {
      if (session.coordinator.acquire(this.id, this.priority, 'Тушение огня/лавы!', 2500)) {
        const used = await this._tryWaterBucket(bot);
        if (used) {
          this.incStat('firesExtinguished', 1);
          this.statusText = 'Потушил себя водой!';
        }
        session.coordinator.release(this.id);
      }
    }

    if (hp <= this.settings.criticalHp || (this.settings.avoidLava && this._isLavaAdjacent(bot))) {
      this._fleeing = true;
    } else if (this._fleeing && hp >= this.settings.safeHpResume && !onFire) {
      this._fleeing = false;
      session.coordinator.release(this.id);
      this.statusText = `Безопасно (HP ${Math.round(hp)})`;
      return;
    }

    if (!this._fleeing) {
      this.statusText = `Мониторинг (HP ${Math.round(hp)})`;
      return;
    }

    if (this.settings.mode === 'autolog' && hp <= this.settings.criticalHp) {
      this.incStat('autoLogs', 1);
      session.log('warn', `[AutoFlee] Критическое HP (${hp.toFixed(1)}) — выполняю безопасный AutoLog!`);
      this.statusText = 'AutoLog сработал!';
      session.disconnect('AutoLog: критическое здоровье');
      return;
    }

    session.coordinator.acquire(this.id, this.priority, `Отступление (HP ${Math.round(hp)})`, 6000);
    this.incStat('retreats', 1);

    const home = session.getWaypoint?.('home') || session.getWaypoint?.('Home');
    if (this.settings.mode === 'retreat_home' && home && session.moveNear) {
      this.statusText = `Бегу в Home (${home.x}, ${home.y}, ${home.z})`;
      session.moveNear(new Vec3(home.x, home.y, home.z), 2);
    } else if (session.moveNear) {
      // Отбегаем на 12 блоков в безопасном направлении
      const angle = bot.entity.yaw + Math.PI;
      const dest = bot.entity.position.offset(Math.sin(angle) * 12, 0, Math.cos(angle) * 12);
      this.statusText = 'Тактическое отступление!';
      session.moveNear(dest, 2);
    }
  }
}

module.exports = { AutoFleeModule };
