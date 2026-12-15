'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { classifyEntity, BOSS_MOBS } = require('../../core/versionCompat');

class PveKillAuraModule extends BaseModule {
  constructor() {
    super({
      id: 'pve_killaura',
      name: 'PvE KillAura',
      category: 'combat',
      icon: '⚔',
      description: 'Автоматический бой с мобами: учёт кулдауна 1.9+, выбор лучшего оружия (Добыча/Небесная кара), криты, кайт криперов. Игроков не атакует.',
      priority: 85,
      tickIntervalMs: 120,
      defaultEnabled: false,
      schema: [
        { key: 'range', label: 'Дистанция атаки', type: 'number', default: 4.5, min: 2.5, max: 6.0, step: 0.2 },
        { key: 'chaseRange', label: 'Дистанция преследования', type: 'number', default: 12, min: 0, max: 32, step: 1 },
        { key: 'autoChase', label: 'Преследовать мобов', type: 'boolean', default: true },
        { key: 'targetHostile', label: 'Атаковать враждебных', type: 'boolean', default: true },
        { key: 'targetBosses', label: 'Атаковать боссов', type: 'boolean', default: true },
        { key: 'targetPassive', label: 'Атаковать мирных (ферма мяса)', type: 'boolean', default: false },
        { key: 'preferLooting', label: 'Приоритет меча с Добычей (Looting)', type: 'boolean', default: true },
        { key: 'respectCooldown', label: 'Учитывать кулдаун удара 1.9+', type: 'boolean', default: true },
        { key: 'criticals', label: 'Критические удары в прыжке', type: 'boolean', default: true },
        { key: 'kiteCreepers', label: 'Кайтить криперов (отходить)', type: 'boolean', default: true },
        { key: 'whitelist', label: 'Только эти мобы (пусто = все)', type: 'list', default: [] },
        { key: 'blacklist', label: 'Игнорировать мобов', type: 'list', default: ['villager', 'iron_golem', 'enderman', 'zombified_piglin'] }
      ]
    });
    this._lastAttackAt = 0;
    this._activeTargetId = null;
  }

  _isValidTarget(entity, botPos) {
    if (!entity || !entity.position || entity.isValid === false) return false;
    const type = classifyEntity(entity);
    if (type === 'player' || type === 'item' || type === 'xp' || type === 'other') return false;

    const name = String(entity.name || '').toLowerCase();
    if (this.settings.blacklist.includes(name)) return false;
    if (this.settings.whitelist.length > 0 && !this.settings.whitelist.includes(name)) return false;

    if (type === 'boss' && !this.settings.targetBosses) return false;
    if (type === 'hostile' && !this.settings.targetHostile) return false;
    if (type === 'passive' && !this.settings.targetPassive) return false;

    const maxRange = this.settings.autoChase
      ? Math.max(this.settings.range, this.settings.chaseRange)
      : this.settings.range;
    const dist = botPos.distanceTo(entity.position);
    return dist <= maxRange;
  }

  _selectBestTarget(bot) {
    const botPos = bot.entity.position;
    let best = null;
    let bestScore = Infinity;

    for (const entity of Object.values(bot.entities)) {
      if (entity === bot.entity) continue;
      if (!this._isValidTarget(entity, botPos)) continue;
      const dist = botPos.distanceTo(entity.position);
      const name = String(entity.name || '').toLowerCase();
      // Приоритет: криперы вплотную и боссы, затем ближайшие
      let weight = dist;
      if (name === 'creeper' && dist < 5) weight -= 3;
      if (BOSS_MOBS.has(name)) weight -= 2;
      if (weight < bestScore) {
        bestScore = weight;
        best = entity;
      }
    }
    return best;
  }

  async _equipBestWeapon(session, targetName) {
    const bot = session.bot;
    const items = bot.inventory.items();
    let bestItem = null;
    let bestScore = 0;

    for (const item of items) {
      const score = session.compat.scoreWeapon(item, targetName, this.settings.preferLooting);
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (bestItem && (!bot.heldItem || bot.heldItem.slot !== bestItem.slot)) {
      await bot.equip(bestItem, 'hand');
    }
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const target = this._selectBestTarget(bot);
    if (!target) {
      if (this._activeTargetId !== null) {
        this._activeTargetId = null;
        session.coordinator.release(this.id);
        bot.setControlState('back', false);
        bot.setControlState('jump', false);
      }
      this.statusText = 'Поиск мобов...';
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Бой: ${target.name}`, 5000)) {
      this.statusText = 'Ожидание (выживание)';
      return;
    }

    this._activeTargetId = target.id;
    const targetName = String(target.name || 'mob').toLowerCase();
    const dist = bot.entity.position.distanceTo(target.position);
    this.statusText = `Цель: ${target.name} (${dist.toFixed(1)}м)`;

    await this._equipBestWeapon(session, targetName);

    const aimPos = target.position.offset(0, (target.height || 1.6) * 0.65, 0);
    await bot.lookAt(aimPos, true);

    // Кайт криперов: если крипер слишком близко, отступаем сразу после удара
    if (this.settings.kiteCreepers && targetName === 'creeper' && dist < 3.4) {
      bot.setControlState('back', true);
      bot.setControlState('sprint', false);
    } else {
      bot.setControlState('back', false);
    }

    if (dist > this.settings.range) {
      if (this.settings.autoChase && session.moveNear) {
        session.moveNear(target.position, Math.max(2, this.settings.range - 1.2));
      }
      return;
    }

    // Останавливаем бег на цель, чтобы точно нанести удар
    if (session.stopPathfinding) session.stopPathfinding();

    // Критический удар в прыжке (в начале падения)
    if (this.settings.criticals && bot.entity.onGround && targetName !== 'creeper') {
      bot.setControlState('jump', true);
      setTimeout(() => {
        try { bot.setControlState('jump', false); } catch {}
      }, 150);
    }

    const cooldown = this.settings.respectCooldown
      ? session.compat.getWeaponCooldownMs(bot.heldItem)
      : 140;

    const now = Date.now();
    if (now - this._lastAttackAt >= cooldown) {
      bot.attack(target);
      this._lastAttackAt = now;
      this.incStat('hits', 1);
      session.recordMetric('hits', 1);

      if (this.settings.kiteCreepers && targetName === 'creeper') {
        bot.setControlState('back', true);
        setTimeout(() => {
          try { bot.setControlState('back', false); } catch {}
        }, 420);
      }
    }
  }

  onEvent(eventName, args, session) {
    if (eventName === 'entityDead') {
      const entity = args[0];
      if (entity && (entity.id === this._activeTargetId || classifyEntity(entity) === 'hostile')) {
        const dist = session.bot?.entity?.position?.distanceTo(entity.position) ?? 99;
        if (dist <= 8) {
          this.incStat('kills', 1);
          session.recordMetric('kills', 1);
        }
      }
    }
  }

  onDisable(session) {
    this._activeTargetId = null;
    try {
      session.bot?.setControlState('back', false);
      session.bot?.setControlState('jump', false);
    } catch {}
  }
}

module.exports = { PveKillAuraModule };
