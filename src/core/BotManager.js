'use strict';

const { BotSession } = require('./BotSession');
const { loadConfig, saveConfig } = require('./Storage');

class BotManager {
  constructor(opts = {}) {
    this.configFile = opts.configFile;
    this.persisted = loadConfig(this.configFile);
    this.sessions = new Map();
    this.activeBotId = null;
    this._seq = 1;

    // Создаём стартовый готовый к подключению профиль (НЕ фейковый симулятор!)
    const last = this.persisted.lastAccount || {};
    this.createRealBot({
      host: last.host || 'localhost',
      port: last.port || 25565,
      username: last.username || 'VortexFarmer',
      version: last.version || 'auto',
      auth: last.auth || 'offline',
      autoConnect: false
    });
  }

  _nextId() {
    return `mc_${this._seq++}`;
  }

  _persist() {
    saveConfig(this.persisted, this.configFile);
  }

  createRealBot(config = {}) {
    const id = this._nextId();
    const session = new BotSession(id, config);
    this.sessions.set(id, session);
    this.activeBotId = id;

    this.persisted.lastAccount = { ...session.config };
    this._persist();

    if (config.autoConnect) {
      session.connect();
    }
    return session;
  }

  addSavedServer(server) {
    const entry = {
      id: `srv_${Date.now().toString(36)}`,
      name: String(server.name || `${server.host}:${server.port || 25565}`).trim(),
      host: String(server.host || 'localhost').trim(),
      port: Number(server.port) || 25565,
      version: String(server.version || 'auto')
    };
    this.persisted.savedServers.push(entry);
    this._persist();
    return entry;
  }

  removeSavedServer(id) {
    const before = this.persisted.savedServers.length;
    this.persisted.savedServers = this.persisted.savedServers.filter((s) => s.id !== id);
    if (this.persisted.savedServers.length !== before) {
      this._persist();
      return true;
    }
    return false;
  }

  updateBotConfig(id, patch) {
    const bot = this.getBot(id);
    if (!bot) return null;
    bot.updateConfig(patch);
    this.persisted.lastAccount = { ...bot.config };
    this._persist();
    return bot;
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
    session.disconnect('Профиль удалён');
    this.sessions.delete(id);

    if (this.activeBotId === id) {
      this.activeBotId = this.sessions.keys().next().value || null;
    }
    // Всегда держим хотя бы один пустой профиль, чтобы UI оставался готовым к подключению
    if (this.sessions.size === 0) {
      this.createRealBot({ ...this.persisted.lastAccount, autoConnect: false });
    }
    return true;
  }

  listBotsSummary() {
    return Array.from(this.sessions.values()).map((s) => ({
      id: s.id,
      username: s.username,
      host: s.config.host,
      port: s.config.port,
      version: s.detectedVersion,
      status: s.status,
      statusMessage: s.statusMessage,
      activePreset: s.activePreset,
      enabledModulesCount: s.getEnabledModuleNames().length,
      health: s.bot?.health ?? 0,
      task: s.coordinator.getState().label
    }));
  }

  getGlobalState(selectedBotId) {
    const bot = this.getBot(selectedBotId || this.activeBotId);
    return {
      activeBotId: bot?.id || null,
      savedServers: this.persisted.savedServers,
      bots: this.listBotsSummary(),
      activeBot: bot ? bot.getSnapshot() : null
    };
  }

  shutdown() {
    for (const s of this.sessions.values()) {
      s.disconnect('Остановка клиента');
    }
    this.sessions.clear();
  }
}

module.exports = { BotManager };
