'use strict';

const EventEmitter = require('events');
const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const { Vec3 } = require('vec3');

const { createVersionCompat, classifyEntity } = require('./versionCompat');
const { ActionCoordinator } = require('./ActionCoordinator');
const { createAllModules } = require('../modules');
const { getPresetById } = require('./Presets');
const { MacroRunner } = require('./MacroRunner');

class BotSession extends EventEmitter {
  constructor(id, config) {
    super();
    this.id = id;
    this.isSimulator = false;
    this.config = {
      host: config.host || 'localhost',
      port: Number(config.port) || 25565,
      username: config.username || 'VortexFarmer',
      version: config.version || 'auto',
      auth: config.auth || 'offline'
    };

    this.username = this.config.username;
    this.status = 'disconnected'; // disconnected | connecting | online | error
    this.statusMessage = 'Отключён';
    this.detectedVersion = this.config.version === 'auto' ? 'определение...' : this.config.version;
    this.compat = createVersionCompat(this.config.version);

    this.bot = null;
    this.movements = null;
    this.coordinator = new ActionCoordinator();
    this.modules = createAllModules();
    this.waypoints = new Map();
    this.macro = new MacroRunner(this);

    this.logs = [];
    this.metrics = {
      startedAt: Date.now(),
      kills: 0,
      hits: 0,
      blocksMined: 0,
      oresMined: 0,
      cropsHarvested: 0,
      fishCaught: 0,
      itemsStored: 0,
      meals: 0,
      xpGained: 0
    };
    this._lastXpTotal = null;
    this.rateHistory = []; // [{ ts, blocks, kills, crops, stored }]
    this._windowCounts = { blocks: 0, kills: 0, crops: 0, stored: 0 };

    this._tickTimer = null;
    this._historyTimer = null;
    this._reconnectTimer = null;
    this._manualDisconnect = false;
    this.activePreset = null;

    if (config.preset) {
      this.applyPreset(config.preset);
    }
  }

  log(level, text) {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      level, // info | warn | error | chat | system
      text: String(text)
    };
    this.logs.push(entry);
    if (this.logs.length > 250) this.logs.shift();
    this.emit('log', entry);
  }

  recordMetric(key, delta = 1) {
    if (typeof this.metrics[key] === 'number') {
      this.metrics[key] += delta;
    }
    if (key === 'blocksMined') this._windowCounts.blocks += delta;
    if (key === 'kills') this._windowCounts.kills += delta;
    if (key === 'cropsHarvested') this._windowCounts.crops += delta;
    if (key === 'itemsStored') this._windowCounts.stored += delta;
  }

  connect() {
    this._manualDisconnect = false;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this.bot) {
      this._cleanupBot();
    }

    this.status = 'connecting';
    this.statusMessage = `Подключение к ${this.config.host}:${this.config.port}...`;
    this.log('system', `Подключаю бота "${this.config.username}" к ${this.config.host}:${this.config.port} (версия: ${this.config.version}, auth: ${this.config.auth})`);

    const botOpts = {
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      auth: this.config.auth === 'microsoft' ? 'microsoft' : 'offline',
      hideErrors: false,
      checkTimeoutInterval: 45000
    };
    if (this.config.version && this.config.version !== 'auto') {
      botOpts.version = this.config.version;
    } else {
      botOpts.version = false;
    }

    let bot;
    try {
      bot = mineflayer.createBot(botOpts);
    } catch (err) {
      this.status = 'error';
      this.statusMessage = `Ошибка создания клиента: ${err.message}`;
      this.log('error', this.statusMessage);
      return;
    }

    this.bot = bot;
    this._wireBotEvents(bot);
  }

  _wireBotEvents(bot) {
    bot.loadPlugin(pathfinder);

    bot.once('login', () => {
      this.detectedVersion = bot.version || this.config.version;
      this.compat = createVersionCompat(this.detectedVersion);
      this.username = bot.username || this.config.username;
      this.log('system', `Успешный вход на сервер! Версия Minecraft: ${this.detectedVersion}`);
    });

    bot.on('spawn', () => {
      this.status = 'online';
      this.statusMessage = `В игре (${this.detectedVersion})`;
      this.metrics.startedAt = Date.now();
      this._lastXpTotal = bot.experience?.points ?? 0;

      // Настраиваем pathfinder Movements под реальную версию сервера
      try {
        this.movements = new Movements(bot);
        this.movements.canDig = true;
        this.movements.allow1by1towers = false;
        this.movements.scafoldingBlocks = [];
        bot.pathfinder.setMovements(this.movements);
      } catch (err) {
        this.log('warn', `Настройка pathfinder: ${err.message}`);
      }

      // Авто-сохранение точки спавна как Home, если её ещё нет
      if (!this.waypoints.has('home') && bot.entity?.position) {
        const p = bot.entity.position.floored();
        this.setWaypoint('home', p.x, p.y, p.z);
      }

      // Выполняем команду после входа (если задана в AntiAfkModule)
      const antiAfk = this.modules.get('anti_afk');
      if (antiAfk?.settings?.joinCommand) {
        setTimeout(() => {
          this.sendChat(antiAfk.settings.joinCommand);
        }, 1500);
      }

      this._startLoops();
      this.log('info', `Бот заспавнился на (${Math.round(bot.entity.position.x)}, ${Math.round(bot.entity.position.y)}, ${Math.round(bot.entity.position.z)})`);
    });

    bot.on('chat', (username, message) => {
      this.log('chat', `<${username}> ${message}`);
      for (const mod of this.modules.values()) {
        mod.onEvent('chat', [username, message], this);
      }
    });

    bot.on('messagestr', (message) => {
      if (message && !message.startsWith('<')) {
        this.log('system', message);
      }
    });

    bot.on('entityDead', (entity) => {
      for (const mod of this.modules.values()) {
        mod.onEvent('entityDead', [entity], this);
      }
    });

    bot.on('experience', () => {
      const total = bot.experience?.points ?? 0;
      if (this._lastXpTotal !== null && total > this._lastXpTotal) {
        this.metrics.xpGained += (total - this._lastXpTotal);
      }
      this._lastXpTotal = total;
    });

    bot.on('death', () => {
      this.coordinator.release(null, true);
      this.stopPathfinding();
      this.log('warn', 'Бот погиб! Возрождение...');
    });

    bot.on('kicked', (reason) => {
      const msg = typeof reason === 'string' ? reason : JSON.stringify(reason);
      this.log('error', `Кикнут с сервера: ${msg}`);
      this.statusMessage = `Кикнут: ${msg.slice(0, 80)}`;
    });

    bot.on('error', (err) => {
      this.log('error', `Ошибка соединения: ${err.message}`);
      this.status = 'error';
      this.statusMessage = err.message;
    });

    bot.on('end', (reason) => {
      this._stopLoops();
      this.coordinator.release(null, true);
      this.status = 'disconnected';
      this.statusMessage = reason ? `Отключён (${reason})` : 'Соединение закрыто';
      this.log('warn', `Отключён от сервера (${reason || 'end'})`);

      const antiAfk = this.modules.get('anti_afk');
      if (!this._manualDisconnect && antiAfk?.enabled && antiAfk.settings.autoReconnect) {
        const delaySec = antiAfk.settings.reconnectDelaySec || 6;
        this.log('system', `Авто-переподключение через ${delaySec} сек...`);
        this._reconnectTimer = setTimeout(() => {
          if (!this._manualDisconnect) this.connect();
        }, delaySec * 1000);
      }
    });
  }

  _startLoops() {
    this._stopLoops();

    // Основной цикл модулей (каждые 120 мс — каждый модуль сам контролирует свой tickIntervalMs)
    this._tickTimer = setInterval(() => {
      if (!this.bot?.entity || this.status !== 'online') return;
      // Сортируем модули по убыванию приоритета (выживание -> бой -> логистика -> фарм)
      const sorted = Array.from(this.modules.values())
        .filter((m) => m.enabled)
        .sort((a, b) => b.priority - a.priority);

      for (const mod of sorted) {
        mod.runTick(this);
      }
    }, 120);

    // Сбор срезов статистики для графиков каждые 5 секунд
    this._historyTimer = setInterval(() => {
      this.rateHistory.push({
        ts: Date.now(),
        blocks: this._windowCounts.blocks,
        kills: this._windowCounts.kills,
        crops: this._windowCounts.crops,
        stored: this._windowCounts.stored
      });
      this._windowCounts = { blocks: 0, kills: 0, crops: 0, stored: 0 };
      if (this.rateHistory.length > 60) this.rateHistory.shift();
    }, 5000);
  }

  _stopLoops() {
    if (this._tickTimer) {
      clearInterval(this._tickTimer);
      this._tickTimer = null;
    }
    if (this._historyTimer) {
      clearInterval(this._historyTimer);
      this._historyTimer = null;
    }
  }

  _cleanupBot() {
    this._stopLoops();
    if (this.bot) {
      try {
        this.bot.removeAllListeners();
        this.bot.quit('VortexPvE disconnect');
      } catch {}
      this.bot = null;
    }
  }

  disconnect(reason = 'Отключён пользователем') {
    this._manualDisconnect = true;
    this.macro.stop();
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._cleanupBot();
    this.status = 'disconnected';
    this.statusMessage = reason;
    this.coordinator.release(null, true);
    this.log('system', reason);
  }

  // ===== Утилиты навигации и инвентаря для модулей =====

  moveNear(pos, range = 2) {
    if (!this.bot?.pathfinder || !pos) return;
    try {
      const goal = new goals.GoalNear(pos.x, pos.y, pos.z, range);
      this.bot.pathfinder.setGoal(goal, false);
    } catch {}
  }

  stopPathfinding() {
    try {
      this.bot?.pathfinder?.setGoal(null);
    } catch {}
  }

  async equipBestToolForBlock(block, opts = {}) {
    const autoTool = this.modules.get('auto_tool');
    if (autoTool) {
      return autoTool.selectBestTool(this, block, opts);
    }
    return null;
  }

  getInventoryFillRatio() {
    if (!this.bot?.inventory) return 0;
    // Слоты основного инвентаря 9..44 (36 слотов)
    let used = 0;
    for (let s = 9; s <= 44; s++) {
      if (this.bot.inventory.slots[s]) used++;
    }
    return used / 36;
  }

  setWaypoint(name, x, y, z) {
    const key = String(name).trim().toLowerCase();
    if (!key) return null;
    const wp = { name: key, x: Math.round(Number(x)), y: Math.round(Number(y)), z: Math.round(Number(z)) };
    this.waypoints.set(key, wp);
    this.log('info', `Точка "${key}" сохранена: (${wp.x}, ${wp.y}, ${wp.z})`);
    return wp;
  }

  getWaypoint(name) {
    return this.waypoints.get(String(name || '').trim().toLowerCase()) || null;
  }

  deleteWaypoint(name) {
    return this.waypoints.delete(String(name || '').trim().toLowerCase());
  }

  sendChat(text) {
    if (!text) return;
    if (this.bot && this.status === 'online') {
      try {
        this.bot.chat(String(text));
        this.log('chat', `[Вы -> Чат] ${text}`);
      } catch (err) {
        this.log('error', `Не удалось отправить сообщение: ${err.message}`);
      }
    } else {
      this.log('warn', 'Бот не в игре — сообщение не отправлено');
    }
  }

  async dropSlot(slotIndex) {
    if (!this.bot?.inventory) return false;
    const item = this.bot.inventory.slots[Number(slotIndex)];
    if (!item) return false;
    await this.bot.tossStack(item);
    this.log('info', `Выброшен стек: ${item.name} x${item.count}`);
    return true;
  }

  async equipSlot(slotIndex, destination = 'hand') {
    if (!this.bot?.inventory) return false;
    const item = this.bot.inventory.slots[Number(slotIndex)];
    if (!item) return false;
    await this.bot.equip(item, destination);
    this.log('info', `Экипирован: ${item.name} -> ${destination}`);
    return true;
  }

  stopAllTasks() {
    this.macro.stop();
    for (const mod of this.modules.values()) {
      if (mod.category !== 'survival' && mod.id !== 'anti_afk' && mod.id !== 'chat_commander') {
        mod.setEnabled(false, this);
      }
    }
    this.stopPathfinding();
    this.coordinator.release(null, true);
  }

  applyPreset(presetId) {
    const preset = getPresetById(presetId);
    if (!preset) return false;

    const enabledSet = new Set(preset.enabledModules);
    for (const [id, mod] of this.modules.entries()) {
      if (preset.settingsOverrides?.[id]) {
        mod.updateSettings(preset.settingsOverrides[id]);
      }
      mod.setEnabled(enabledSet.has(id), this);
    }
    this.activePreset = preset.id;
    this.log('system', `Активирован пресет: ${preset.icon} ${preset.name}`);
    return true;
  }

  exportProfile() {
    const modules = {};
    for (const [id, mod] of this.modules.entries()) {
      modules[id] = { enabled: mod.enabled, settings: mod.settings };
    }
    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      activePreset: this.activePreset,
      waypoints: Array.from(this.waypoints.values()),
      macro: { loop: this.macro.loop, steps: this.macro.steps },
      modules
    };
  }

  importProfile(profile) {
    if (!profile || typeof profile !== 'object') return false;
    if (profile.modules) {
      for (const [id, cfg] of Object.entries(profile.modules)) {
        const mod = this.modules.get(id);
        if (!mod) continue;
        if (cfg.settings) mod.updateSettings(cfg.settings);
        if (typeof cfg.enabled === 'boolean') mod.setEnabled(cfg.enabled, this);
      }
    }
    if (Array.isArray(profile.waypoints)) {
      this.waypoints.clear();
      for (const wp of profile.waypoints) {
        if (wp?.name) this.setWaypoint(wp.name, wp.x, wp.y, wp.z);
      }
    }
    if (profile.macro?.steps) {
      this.macro.setSteps(profile.macro.steps, profile.macro.loop);
    }
    this.log('system', 'Профиль настроек успешно импортирован!');
    return true;
  }

  getEnabledModuleNames() {
    return Array.from(this.modules.values()).filter((m) => m.enabled).map((m) => m.name);
  }

  // ===== Телеметрия для Web-панели, Радара и OBS HUD =====

  _formatSlot(item, slot) {
    if (!item) return null;
    const ench = this.compat.getEnchantments(item);
    const rem = this.compat.getRemainingDurability(item);
    return {
      slot,
      name: item.name,
      displayName: item.displayName || item.name,
      count: item.count,
      maxDurability: item.maxDurability || null,
      remainingDurability: rem,
      enchants: ench
    };
  }

  getInventorySnapshot() {
    if (!this.bot?.inventory) {
      return { fillPct: 0, held: null, offhand: null, armor: {}, slots: [] };
    }
    const slots = [];
    for (let s = 9; s <= 44; s++) {
      slots.push(this._formatSlot(this.bot.inventory.slots[s], s));
    }
    const armor = {};
    for (const part of ['head', 'torso', 'legs', 'feet']) {
      const idx = this.compat.getEquipmentSlot(this.bot, part);
      armor[part] = this._formatSlot(this.bot.inventory.slots[idx], idx);
    }
    const offIdx = this.compat.getEquipmentSlot(this.bot, 'off-hand');
    return {
      fillPct: Math.round(this.getInventoryFillRatio() * 100),
      held: this._formatSlot(this.bot.heldItem, this.bot.heldItem?.slot ?? -1),
      offhand: this._formatSlot(this.bot.inventory.slots[offIdx], offIdx),
      armor,
      slots
    };
  }

  getRadarSnapshot() {
    if (!this.bot?.entity?.position) {
      return { bot: null, entities: [], pois: [], waypoints: Array.from(this.waypoints.values()) };
    }
    const pos = this.bot.entity.position;
    const entities = [];
    for (const e of Object.values(this.bot.entities)) {
      if (!e || e === this.bot.entity || !e.position) continue;
      const dx = e.position.x - pos.x;
      const dz = e.position.z - pos.z;
      if (Math.abs(dx) > 48 || Math.abs(dz) > 48) continue;
      entities.push({
        id: e.id,
        name: e.username || e.name || 'entity',
        type: classifyEntity(e),
        dx: Number(dx.toFixed(1)),
        dy: Number((e.position.y - pos.y).toFixed(1)),
        dz: Number(dz.toFixed(1))
      });
    }

    // Точки интереса: ближайшие сундуки и ценные руды (лёгкий скан)
    const pois = [];
    if (typeof this.bot.findBlocks === 'function') {
      try {
        const mcBlocks = this.compat.mcData?.blocksByName || {};
        const chestIds = ['chest', 'trapped_chest', 'barrel'].map((n) => mcBlocks[n]?.id).filter(Boolean);
        if (chestIds.length) {
          for (const p of this.bot.findBlocks({ matching: chestIds, maxDistance: 28, count: 10 })) {
            pois.push({ kind: 'chest', label: 'Сундук', dx: p.x - pos.x, dz: p.z - pos.z });
          }
        }
        const oreIds = ['diamond_ore', 'deepslate_diamond_ore', 'ancient_debris', 'emerald_ore', 'gold_ore', 'deepslate_gold_ore']
          .map((n) => mcBlocks[n]?.id).filter(Boolean);
        if (oreIds.length) {
          for (const p of this.bot.findBlocks({ matching: oreIds, maxDistance: 24, count: 12 })) {
            const b = this.bot.blockAt(p);
            pois.push({ kind: 'ore', label: b?.name || 'ore', dx: p.x - pos.x, dz: p.z - pos.z });
          }
        }
      } catch {}
    }

    return {
      bot: {
        x: Number(pos.x.toFixed(1)),
        y: Number(pos.y.toFixed(1)),
        z: Number(pos.z.toFixed(1)),
        yaw: this.bot.entity.yaw || 0
      },
      entities: entities.slice(0, 80),
      pois,
      waypoints: Array.from(this.waypoints.values())
    };
  }

  getHourlyRates() {
    const elapsedHr = Math.max((Date.now() - this.metrics.startedAt) / 3600000, 1 / 3600);
    return {
      uptimeSec: Math.floor((Date.now() - this.metrics.startedAt) / 1000),
      killsPerHr: Math.round(this.metrics.kills / elapsedHr),
      blocksPerHr: Math.round(this.metrics.blocksMined / elapsedHr),
      oresPerHr: Math.round(this.metrics.oresMined / elapsedHr),
      cropsPerHr: Math.round(this.metrics.cropsHarvested / elapsedHr),
      fishPerHr: Math.round(this.metrics.fishCaught / elapsedHr),
      itemsStoredPerHr: Math.round(this.metrics.itemsStored / elapsedHr),
      xpPerHr: Math.round(this.metrics.xpGained / elapsedHr)
    };
  }

  getSnapshot() {
    const pos = this.bot?.entity?.position;
    return {
      id: this.id,
      isSimulator: false,
      username: this.username,
      config: { ...this.config },
      status: this.status,
      statusMessage: this.statusMessage,
      detectedVersion: this.detectedVersion,
      activePreset: this.activePreset,
      vitals: {
        health: Number((this.bot?.health ?? 0).toFixed(1)),
        maxHealth: 20,
        food: Number((this.bot?.food ?? 0).toFixed(1)),
        saturation: Number((this.bot?.foodSaturation ?? 0).toFixed(1)),
        xpLevel: this.bot?.experience?.level ?? 0,
        xpProgress: this.bot?.experience?.progress ?? 0,
        dimension: this.bot?.game?.dimension || 'overworld',
        gamemode: this.bot?.game?.gameMode || 'survival',
        position: pos ? { x: Number(pos.x.toFixed(1)), y: Number(pos.y.toFixed(1)), z: Number(pos.z.toFixed(1)) } : null
      },
      coordinator: this.coordinator.getState(),
      modules: Array.from(this.modules.values()).map((m) => m.serialize()),
      inventory: this.getInventorySnapshot(),
      radar: this.getRadarSnapshot(),
      waypoints: Array.from(this.waypoints.values()),
      macro: this.macro.getState(),
      metrics: { ...this.metrics },
      rates: this.getHourlyRates(),
      rateHistory: this.rateHistory,
      logs: this.logs.slice(-80)
    };
  }
}

module.exports = { BotSession };
