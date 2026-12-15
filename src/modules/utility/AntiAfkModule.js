'use strict';

const { BaseModule } = require('../../core/BaseModule');

class AntiAfkModule extends BaseModule {
  constructor() {
    super({
      id: 'anti_afk',
      name: 'Anti-AFK & Auto-Reconnect',
      category: 'utility',
      icon: '🔄',
      description: 'Имитирует естественные микродвижения против кика за AFK, автоматически переподключается при разрыве и отправляет стартовые команды (/login, /home).',
      priority: 10,
      tickIntervalMs: 3000,
      defaultEnabled: true,
      schema: [
        { key: 'intervalSec', label: 'Интервал анти-AFK (сек)', type: 'number', default: 25, min: 5, max: 180, step: 5 },
        { key: 'swingArm', label: 'Взмах рукой', type: 'boolean', default: true },
        { key: 'microJump', label: 'Лёгкий прыжок / поворот головы', type: 'boolean', default: true },
        { key: 'autoReconnect', label: 'Авто-переподключение при разрыве', type: 'boolean', default: true },
        { key: 'reconnectDelaySec', label: 'Задержка переподключения (сек)', type: 'number', default: 6, min: 2, max: 60, step: 1 },
        { key: 'joinCommand', label: 'Команда после входа (напр. /home farm)', type: 'string', default: '' }
      ]
    });
    this._lastActionAt = 0;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const now = Date.now();
    const waitMs = this.settings.intervalSec * 1000;
    if (now - this._lastActionAt < waitMs) {
      const left = Math.ceil((waitMs - (now - this._lastActionAt)) / 1000);
      this.statusText = `Активен (след. через ${left}с)`;
      return;
    }

    if (!session.coordinator.canRun(this.id, this.priority)) {
      this._lastActionAt = now;
      this.statusText = 'Бот уже в движении';
      return;
    }

    this._lastActionAt = now;
    if (this.settings.microJump) {
      const yaw = bot.entity.yaw + (Math.random() - 0.5) * 0.7;
      const pitch = (Math.random() - 0.5) * 0.3;
      await bot.look(yaw, pitch, false);
      bot.setControlState('jump', true);
      setTimeout(() => {
        try { bot.setControlState('jump', false); } catch {}
      }, 220);
    }
    if (this.settings.swingArm && typeof bot.swingArm === 'function') {
      bot.swingArm('right');
    }
    this.incStat('actions', 1);
    this.statusText = 'Анти-AFK импульс выполнен';
  }
}

module.exports = { AntiAfkModule };
