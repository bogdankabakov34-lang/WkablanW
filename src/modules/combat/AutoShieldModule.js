'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { RANGED_THREATS } = require('../../core/versionCompat');

class AutoShieldModule extends BaseModule {
  constructor() {
    super({
      id: 'auto_shield',
      name: 'Auto Shield Parry',
      category: 'combat',
      icon: '🛡',
      description: 'Автоматически поднимает щит в левой руке при угрозе от скелетов, криперов, разбойников или летящих стрел.',
      priority: 88,
      tickIntervalMs: 150,
      defaultEnabled: false,
      schema: [
        { key: 'creeperRange', label: 'Блок от крипера (радиус)', type: 'number', default: 5.5, min: 3, max: 10, step: 0.5 },
        { key: 'rangedRange', label: 'Блок от стрелков (радиус)', type: 'number', default: 12, min: 5, max: 24, step: 1 },
        { key: 'blockDurationMs', label: 'Длительность блока (мс)', type: 'number', default: 750, min: 300, max: 2000, step: 50 }
      ]
    });
    this._blockingUntil = 0;
    this._isBlocking = false;
  }

  _hasShieldInOffhand(session) {
    const bot = session.bot;
    const offSlot = session.compat.getEquipmentSlot(bot, 'off-hand');
    const offItem = bot.inventory.slots[offSlot];
    return offItem && offItem.name === 'shield';
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const now = Date.now();
    if (this._isBlocking && now >= this._blockingUntil) {
      bot.deactivateItem();
      this._isBlocking = false;
      this.statusText = 'Готов к блоку';
      session.coordinator.release(this.id);
      return;
    }

    if (!this._hasShieldInOffhand(session)) {
      const shield = bot.inventory.items().find((i) => i.name === 'shield');
      if (!shield) {
        this.statusText = 'Нет щита';
        return;
      }
      // Если в левой руке нет тотема — надеваем щит
      const offSlot = session.compat.getEquipmentSlot(bot, 'off-hand');
      const offItem = bot.inventory.slots[offSlot];
      if (!session.compat.isTotem(offItem)) {
        await bot.equip(shield, 'off-hand');
      } else {
        this.statusText = 'Тотем в приоритете';
        return;
      }
    }

    const pos = bot.entity.position;
    let threat = null;

    for (const e of Object.values(bot.entities)) {
      if (!e || e === bot.entity || !e.position) continue;
      const name = String(e.name || '').toLowerCase();
      const dist = pos.distanceTo(e.position);

      if ((name === 'arrow' || name === 'spectral_arrow' || name === 'trident') && dist < 8) {
        threat = e;
        break;
      }
      if (name === 'creeper' && dist <= this.settings.creeperRange) {
        threat = e;
        break;
      }
      if (RANGED_THREATS.has(name) && dist <= this.settings.rangedRange) {
        threat = e;
      }
    }

    if (threat && !this._isBlocking) {
      if (session.coordinator.acquire(this.id, this.priority, `Блок щитом: ${threat.name}`, 1800)) {
        await bot.lookAt(threat.position.offset(0, 1.2, 0), true);
        bot.activateItem(true); // off-hand shield raise
        this._isBlocking = true;
        this._blockingUntil = now + this.settings.blockDurationMs;
        this.incStat('blocks', 1);
        this.statusText = `Блок от ${threat.name}!`;
      }
    } else if (!this._isBlocking) {
      this.statusText = 'Дежурство';
    }
  }

  onDisable(session) {
    if (this._isBlocking) {
      try { session.bot?.deactivateItem(); } catch {}
      this._isBlocking = false;
    }
  }
}

module.exports = { AutoShieldModule };
