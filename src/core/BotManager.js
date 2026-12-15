'use strict';

const { BotSession } = require('./BotSession');
const { SimulatorSession } = require('./SimulatorSession');

class BotManager {
  constructor(opts = {}) {
    this.sessions = new Map();
    this.activeBotId = null;
    this._seq = 1;

    if (opts.startWithDemo !== false) {
      this.createDemoBot({ username: 'VortexDemo_01', version: '1.21.4', preset: 'all_in_one' });
    }
  }

  _nextId(prefix = 'bot') {
    return `${prefix}_${this._seq++}`;
  }

  createRealBot(config) {
    const id = this._nextId('mc');
    const session = new BotSession(id, config);
    this.sessions.set(id, session);
    this.activeBotId = id;
    if (config.autoConnect !== false) {
      session.connect();
    }
    return session;
  }

  createDemoBot(config = {}) {
    const id = this._nextId('demo');
    const session = new SimulatorSession(id, config);
    this.sessions.set(id, session);
    if (!this.activeBotId) this.activeBotId = id;
    return session;
  }

  getBot(id) {
    if (!id || id === 'active') {
      return this.sessions.get(this.activeBotId) || this.sessions.values().next().value || null;
    }
    return this.sessions.get(id) || null;
  }

  setActiveBot(id) {
    if (this.sessions.has(id)) {
      this.activeBotId = id;
      return true;
    }
    return false;
  }

  removeBot(id) {
    const session = this.sessions.get(id);
    if (!session) return false;
    if (typeof session.destroy === 'function') session.destroy();
    else session.disconnect('Удалён пользователем');
    this.sessions.delete(id);

    if (this.activeBotId === id) {
      const next = this.sessions.keys().next().value || null;
      this.activeBotId = next;
    }
    return true;
  }

  listBotsSummary() {
    return Array.from(this.sessions.values()).map((s) => ({
      id: s.id,
      username: s.username,
      isSimulator: s.isSimulator,
      host: s.config.host,
      port: s.config.port,
      version: s.detectedVersion,
      status: s.status,
      statusMessage: s.statusMessage,
      activePreset: s.activePreset,
      enabledModulesCount: s.getEnabledModuleNames().length,
      health: s.isSimulator ? s.simVitals.health : (s.bot?.health ?? 0),
      task: s.coordinator.getState().label
    }));
  }

  getGlobalState(selectedBotId) {
    const bot = this.getBot(selectedBotId || this.activeBotId);
    return {
      activeBotId: bot?.id || null,
      bots: this.listBotsSummary(),
      activeBot: bot ? bot.getSnapshot() : null
    };
  }

  shutdown() {
    for (const s of this.sessions.values()) {
      if (typeof s.destroy === 'function') s.destroy();
      else s.disconnect('Остановка сервера');
    }
    this.sessions.clear();
  }
}

module.exports = { BotManager };
