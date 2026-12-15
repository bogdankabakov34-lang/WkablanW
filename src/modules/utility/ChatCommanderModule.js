'use strict';

const { BaseModule } = require('../../core/BaseModule');

class ChatCommanderModule extends BaseModule {
  constructor() {
    super({
      id: 'chat_commander',
      name: 'In-Game Chat Controller',
      category: 'utility',
      icon: '💬',
      description: 'Управление ботом прямо из чата Minecraft во время съёмки видео: !come, !follow, !stop, !preset mobfarm, !toggle pve_killaura, !status, !help.',
      priority: 30,
      tickIntervalMs: 2000,
      defaultEnabled: true,
      schema: [
        { key: 'prefix', label: 'Префикс команд', type: 'string', default: '!' },
        { key: 'owners', label: 'Ники владельцев (пусто = все)', type: 'list', default: [] },
        { key: 'replyInChat', label: 'Отвечать в игровой чат', type: 'boolean', default: true }
      ]
    });
    this._followingPlayer = null;
  }

  _reply(session, text) {
    session.log('chat', `[ChatCmd] ${text}`);
    if (this.settings.replyInChat && session.bot && typeof session.bot.chat === 'function') {
      try {
        session.bot.chat(text);
      } catch {}
    }
  }

  onEvent(eventName, args, session) {
    if (!this.enabled || eventName !== 'chat') return;
    const [username, message] = args;
    if (!username || !message || username === session.username) return;

    const owners = this.settings.owners || [];
    if (owners.length > 0 && !owners.includes(String(username).toLowerCase())) return;

    const prefix = this.settings.prefix || '!';
    if (!message.startsWith(prefix)) return;

    const parts = message.slice(prefix.length).trim().split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const arg = parts.slice(1).join(' ');

    this.incStat('commandsRun', 1);

    if (cmd === 'help') {
      this._reply(session, `Команды: ${prefix}come, ${prefix}follow, ${prefix}stop, ${prefix}status, ${prefix}preset <id>, ${prefix}toggle <mod>, ${prefix}wp <name>`);
    } else if (cmd === 'come') {
      const player = session.bot?.players?.[username]?.entity;
      if (player?.position && session.moveNear) {
        this._followingPlayer = null;
        session.moveNear(player.position, 2);
        this._reply(session, `Иду к ${username}!`);
      } else {
        this._reply(session, `Не вижу игрока ${username} рядом.`);
      }
    } else if (cmd === 'follow') {
      this._followingPlayer = username;
      this._reply(session, `Следую за ${username}!`);
    } else if (cmd === 'stop') {
      this._followingPlayer = null;
      session.stopAllTasks();
      this._reply(session, 'Все задачи фарма остановлены.');
    } else if (cmd === 'status') {
      const active = session.getEnabledModuleNames().length;
      const hp = Math.round(session.bot?.health ?? 20);
      this._reply(session, `HP:${hp}/20 | Модулей:${active} | Задача:${session.coordinator.getState().label}`);
    } else if (cmd === 'preset' && arg) {
      const ok = session.applyPreset(arg.toLowerCase());
      this._reply(session, ok ? `Применён пресет: ${arg}` : `Пресет "${arg}" не найден.`);
    } else if (cmd === 'toggle' && arg) {
      const mod = session.modules.get(arg.toLowerCase());
      if (mod) {
        mod.setEnabled(!mod.enabled, session);
        this._reply(session, `${mod.name}: ${mod.enabled ? 'ВКЛ' : 'ВЫКЛ'}`);
      } else {
        this._reply(session, `Модуль "${arg}" не найден.`);
      }
    } else if (cmd === 'wp' && arg) {
      const pos = session.bot?.entity?.position?.floored();
      if (pos) {
        session.setWaypoint(arg.toLowerCase(), pos.x, pos.y, pos.z);
        this._reply(session, `Сохранена точка "${arg}" (${pos.x}, ${pos.y}, ${pos.z})`);
      }
    }
  }

  async onTick(session) {
    if (this._followingPlayer && session.bot?.players?.[this._followingPlayer]?.entity) {
      const ent = session.bot.players[this._followingPlayer].entity;
      const dist = session.bot.entity.position.distanceTo(ent.position);
      this.statusText = `Следую за ${this._followingPlayer} (${dist.toFixed(1)}м)`;
      if (dist > 3.0 && session.moveNear) {
        session.moveNear(ent.position, 2);
      }
    } else {
      this.statusText = `Слушаю чат (префикс "${this.settings.prefix}")`;
    }
  }
}

module.exports = { ChatCommanderModule };
