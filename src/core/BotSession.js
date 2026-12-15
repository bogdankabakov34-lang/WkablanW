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

const TERRAIN_COLORS = {
  water: '#1d4ed8',
  flowing_water: '#2563eb',
  lava: '#ea580c',
  flowing_lava: '#f97316',
  grass_block: '#15803d',
  grass: '#15803d',
  farmland: '#78350f',
  wheat: '#ca8a04',
  carrots: '#16a34a',
  potatoes: '#16a34a',
  sand: '#d4b483',
  gravel: '#64748b',
  dirt: '#713f12',
  stone: '#475569',
  deepslate: '#1e293b',
  cobblestone: '#52525b',
  netherrack: '#7f1d1d',
  end_stone: '#d6d3a1',
  snow: '#e2e8f0',
  ice: '#38bdf8',
  chest: '#f59e0b',
  barrel: '#d97706'
};

function blockColor(name = '') {
  if (!name) return null;
  if (TERRAIN_COLORS[name]) return TERRAIN_COLORS[name];
  if (name.includes('leaves')) return '#14532d';
  if (name.includes('log') || name.includes('planks')) return '#92400e';
  if (name.includes('diamond_ore')) return '#22d3ee';
  if (name.includes('gold_ore')) return '#facc15';
  if (name.includes('iron_ore')) return '#cbd5e1';
  if (name.includes('ancient_debris')) return '#f43f5e';
  if (name.includes('ore')) return '#60a5fa';
  return '#334155';
}

class BotSession extends EventEmitter {
  constructor(id, config = {}) {
    super();
    this.id = id;
    this.config = {
      host: config.host || 'localhost',
      port: Number(config.port) || 25565,
      username: config.username || 'VortexFarmer',
      version: config.version || 'auto',
      auth: config.auth === 'microsoft' ? 'microsoft' : 'offline'
    };

    this.username = this.config.username;
    this.status = 'disconnected'; // disconnected | connecting | online | error
    this.statusMessage = 'Готов к подключению';
    this.detectedVersion = this.config.version === 'auto' ? 'auto' : this.config.version;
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
    this.rateHistory = [];
    this._windowCounts = { blocks: 0, kills: 0, crops: 0, stored: 0 };
    this._followingPlayer = null;
    this._terrainCache = { ts: 0, cells: [] };

    this._tickTimer = null;
    this._historyTimer = null;
    this._reconnectTimer = null;
    this._manualDisconnect = false;
    this.activePreset = null;

    if (config.preset) {
      this.applyPreset(config.preset);
    }

    this.log('system', `Профиль "${this.username}" создан. Укажите IP сервера и нажмите «Подключиться».`);
  }

  updateConfig(patch = {}) {
    if (patch.host !== undefined) this.config.host = String(patch.host).trim() || 'localhost';
    if (patch.port !== undefined) this.config.port = Number(patch.port) || 25565;
    if (patch.username !== undefined) {
      this.config.username = String(patch.username).trim() || 'VortexFarmer';
      if (this.status !== 'online') this.username = this.config.username;
    }
    if (patch.version !== undefined) {
      this.config.version = String(patch.version) || 'auto';
      if (this.status !== 'online') {
        this.detectedVersion = this.config.version;
        this.compat = createVersionCompat(this.config.version);
      }
    }
    if (patch.auth !== undefined) {
      this.config.auth = patch.auth === 'microsoft' ? 'microsoft' : 'offline';
    }
  }

  log(level, text) {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      level,
      text: String(text)
    };
    this.logs.push(entry);
    if (this.logs.length > 300) this.logs.shift();
    this.emit('log', entry);
  }

  recordMetric(key, delta = 1) {
    if (typeof this.metrics[key] === 'number') this.metrics[key] += delta;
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
    if (this.bot) this._cleanupBot();

    this.status = 'connecting';
    this.statusMessage = `Подключение к ${this.config.host}:${this.config.port}...`;
    this.log('system', `Подключаю "${this.config.username}" к ${this.config.host}:${this.config.port} (версия: ${this.config.version}, auth: ${this.config.auth})`);

    const botOpts = {
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      auth: this.config.auth === 'microsoft' ? 'microsoft' : 'offline',
      hideErrors: false,
      checkTimeoutInterval: 45000
    };
    botOpts.version = (this.config.version && this.config.version !== 'auto') ? this.config.version : false;

    let bot;
    try {
      bot = mineflayer.createBot(botOpts);
    } catch (err) {
      this.status = 'error';
      this.statusMessage = `Ошибка запуска клиента: ${err.message}`;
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
      this.log('system', `Вход выполнен! Сервер: ${this.config.host}:${this.config.port} | Версия MC: ${this.detectedVersion}`);
    });

    bot.on('spawn', () => {
      this.status = 'online';
      this.statusMessage = `В игре · MC ${this.detectedVersion}`;
      this.metrics.startedAt = Date.now();
      this._lastXpTotal = bot.experience?.points ?? 0;

      try {
        this.movements = new Movements(bot);
        this.movements.canDig = true;
        this.movements.allow1by1towers = false;
        this.movements.scafoldingBlocks = [];
        bot.pathfinder.setMovements(this.movements);
      } catch (err) {
        this.log('warn', `Pathfinder: ${err.message}`);
      }

      if (!this.waypoints.has('home') && bot.entity?.position) {
        const p = bot.entity.position.floored();
        this.setWaypoint('home', p.x, p.y, p.z);
      }

      const antiAfk = this.modules.get('anti_afk');
      if (antiAfk?.settings?.joinCommand) {
        setTimeout(() => this.sendChat(antiAfk.settings.joinCommand), 1500);
      }

      this._startLoops();
      const pos = bot.entity.position;
      this.log('info', `Спавн на координатах (${Math.round(pos.x)}, ${Math.round(pos.y)}, ${Math.round(pos.z)})`);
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
      this.log('warn', 'Персонаж погиб! Возрождение...');
    });

    bot.on('kicked', (reason) => {
      const msg = typeof reason === 'string' ? reason : JSON.stringify(reason);
      this.log('error', `Кик с сервера: ${msg}`);
      this.statusMessage = `Кик: ${msg.slice(0, 90)}`;
    });

    bot.on('error', (err) => {
      this.log('error', `Ошибка подключения: ${err.message}`);
      this.status = 'error';
      this.statusMessage = err.message;
    });

    bot.on('end', (reason) => {
      this._stopLoops();
      this.coordinator.release(null, true);
      this.status = 'disconnected';
      this.statusMessage = reason ? `Отключён (${reason})` : 'Отключён от сервера';
      this.log('warn', `Соединение закрыто (${reason || 'end'})`);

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

    this._tickTimer = setInterval(() => {
      if (!this.bot?.entity || this.status !== 'online') return;

      // Ручное следование за игроком (если включено с панели игроков)
      if (this._followingPlayer) {
        const target = this.bot.players?.[this._followingPlayer]?.entity;
        if (target?.position) {
          const dist = this.bot.entity.position.distanceTo(target.position);
          if (dist > 3.0) this.moveNear(target.position, 2);
        }
      }

      const sorted = Array.from(this.modules.values())
        .filter((m) => m.enabled)
        .sort((a, b) => b.priority - a.priority);

      for (const mod of sorted) {
        mod.runTick(this);
      }
    }, 120);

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
    if (this._tickTimer) { clearInterval(this._tickTimer); this._tickTimer = null; }
    if (this._historyTimer) { clearInterval(this._historyTimer); this._historyTimer = null; }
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
    this._followingPlayer = null;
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

  // ===== Прямое управление и взаимодействие с игроками =====

  setManualControl(control, pressed) {
    if (!this.bot || this.status !== 'online') return false;
    const allowed = ['forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint'];
    if (!allowed.includes(control)) return false;
    if (pressed) {
      this._followingPlayer = null;
      this.stopPathfinding();
    }
    this.bot.setControlState(control, Boolean(pressed));
    return true;
  }

  manualAction(action, payload = {}) {
    if (!this.bot || this.status !== 'online') return false;
    if (action === 'come_to_player' && payload.username) {
      this._followingPlayer = null;
      const ent = this.bot.players?.[payload.username]?.entity;
      if (!ent?.position) {
        this.log('warn', `Игрок ${payload.username} слишком далеко (вне прогрузки чанков).`);
        return false;
      }
      this.moveNear(ent.position, 2);
      this.log('info', `Иду к игроку ${payload.username}`);
      return true;
    }
    if (action === 'follow_player') {
      this._followingPlayer = payload.username || null;
      if (this._followingPlayer) this.log('info', `Следую за игроком ${this._followingPlayer}`);
      else {
        this.stopPathfinding();
        this.log('info', 'Следование остановлено');
      }
      return true;
    }
    if (action === 'add_owner' && payload.username) {
      const chatMod = this.modules.get('chat_commander');
      if (chatMod) {
        const owners = new Set(chatMod.settings.owners || []);
        owners.add(String(payload.username).toLowerCase());
        chatMod.updateSettings({ owners: Array.from(owners) });
        this.log('info', `Игрок ${payload.username} добавлен в владельцы чат-команд`);
      }
      return true;
    }
    if (action === 'swing') {
      this.bot.swingArm('right');
      return true;
    }
    if (action === 'respawn' && typeof this.bot.respawn === 'function') {
      this.bot.respawn();
      return true;
    }
    return false;
  }

  // ===== Утилиты навигации и инвентаря =====

  moveNear(pos, range = 2) {
    if (!this.bot?.pathfinder || !pos) return;
    try {
      this.bot.pathfinder.setGoal(new goals.GoalNear(pos.x, pos.y, pos.z, range), false);
    } catch {}
  }

  stopPathfinding() {
    try { this.bot?.pathfinder?.setGoal(null); } catch {}
  }

  async equipBestToolForBlock(block, opts = {}) {
    const autoTool = this.modules.get('auto_tool');
    return autoTool ? autoTool.selectBestTool(this, block, opts) : null;
  }

  getInventoryFillRatio() {
    if (!this.bot?.inventory) return 0;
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
        this.log('chat', `[Вы -> Сервер] ${text}`);
      } catch (err) {
        this.log('error', `Ошибка отправки чата: ${err.message}`);
      }
    } else {
      this.log('warn', 'Подключитесь к серверу, чтобы отправлять команды и сообщения в чат.');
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
    this.log('info', `Взято в руку: ${item.name}`);
    return true;
  }

  stopAllTasks() {
    this._followingPlayer = null;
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
      if (preset.settingsOverrides?.[id]) mod.updateSettings(preset.settingsOverrides[id]);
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
      config: { ...this.config },
      activePreset: this.activePreset,
      waypoints: Array.from(this.waypoints.values()),
      macro: { loop: this.macro.loop, steps: this.macro.steps },
      modules
    };
  }

  importProfile(profile) {
    if (!profile || typeof profile !== 'object') return false;
    if (profile.config) this.updateConfig(profile.config);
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

  // ===== Реальная телеметрия сервера =====

  _formatSlot(item, slot) {
    if (!item) return null;
    return {
      slot,
      name: item.name,
      displayName: item.displayName || item.name,
      count: item.count,
      maxDurability: item.maxDurability || null,
      remainingDurability: this.compat.getRemainingDurability(item),
      enchants: this.compat.getEnchantments(item)
    };
  }

  getInventorySnapshot() {
    if (!this.bot?.inventory) {
      return { fillPct: 0, held: null, offhand: null, armor: {}, slots: new Array(36).fill(null) };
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

  getPlayersSnapshot() {
    if (!this.bot?.players) return [];
    const myPos = this.bot.entity?.position;
    return Object.values(this.bot.players)
      .filter((p) => p && p.username)
      .map((p) => {
        const entPos = p.entity?.position;
        return {
          username: p.username,
          isSelf: p.username === this.username,
          ping: p.ping ?? 0,
          gamemode: p.gamemode ?? 0,
          inRange: Boolean(entPos),
          distance: (myPos && entPos) ? Number(myPos.distanceTo(entPos).toFixed(1)) : null,
          following: this._followingPlayer === p.username
        };
      })
      .sort((a, b) => (a.isSelf ? -1 : b.isSelf ? 1 : a.username.localeCompare(b.username)));
  }

  _sampleRealTerrain() {
    const now = Date.now();
    if (now - this._terrainCache.ts < 1500) return this._terrainCache.cells;
    if (!this.bot?.entity?.position || typeof this.bot.blockAt !== 'function') return [];

    const base = this.bot.entity.position.floored();
    const cells = [];
    const radius = 16;
    const step = 2;

    for (let dx = -radius; dx <= radius; dx += step) {
      for (let dz = -radius; dz <= radius; dz += step) {
        let found = null;
        for (let dy = 6; dy >= -6; dy--) {
          const blk = this.bot.blockAt(new Vec3(base.x + dx, base.y + dy, base.z + dz));
          if (blk && blk.name !== 'air' && blk.name !== 'cave_air' && blk.name !== 'void_air') {
            found = blk;
            break;
          }
        }
        if (found) {
          cells.push({ dx, dz, color: blockColor(found.name) });
        }
      }
    }
    this._terrainCache = { ts: now, cells };
    return cells;
  }

  getRadarSnapshot() {
    if (!this.bot?.entity?.position) {
      return { bot: null, terrain: [], entities: [], pois: [], waypoints: Array.from(this.waypoints.values()) };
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

    const pois = [];
    if (typeof this.bot.findBlocks === 'function') {
      try {
        const mcBlocks = this.compat.mcData?.blocksByName || {};
        const chestIds = ['chest', 'trapped_chest', 'barrel'].map((n) => mcBlocks[n]?.id).filter(Boolean);
        if (chestIds.length) {
          for (const p of this.bot.findBlocks({ matching: chestIds, maxDistance: 28, count: 12 })) {
            pois.push({ kind: 'chest', label: 'Сундук', dx: p.x - pos.x, dz: p.z - pos.z });
          }
        }
        const oreIds = ['diamond_ore', 'deepslate_diamond_ore', 'ancient_debris', 'emerald_ore', 'gold_ore', 'deepslate_gold_ore']
          .map((n) => mcBlocks[n]?.id).filter(Boolean);
        if (oreIds.length) {
          for (const p of this.bot.findBlocks({ matching: oreIds, maxDistance: 24, count: 16 })) {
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
      terrain: this._sampleRealTerrain(),
      entities: entities.slice(0, 100),
      pois,
      waypoints: Array.from(this.waypoints.values())
    };
  }

  getHourlyRates() {
    const elapsedHr = Math.max((Date.now() - this.metrics.startedAt) / 3600000, 1 / 3600);
    return {
      uptimeSec: this.status === 'online' ? Math.floor((Date.now() - this.metrics.startedAt) / 1000) : 0,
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
      username: this.username,
      config: { ...this.config },
      status: this.status,
      statusMessage: this.statusMessage,
      detectedVersion: this.detectedVersion,
      activePreset: this.activePreset,
      followingPlayer: this._followingPlayer,
      vitals: {
        health: Number((this.bot?.health ?? 0).toFixed(1)),
        maxHealth: 20,
        food: Number((this.bot?.food ?? 0).toFixed(1)),
        saturation: Number((this.bot?.foodSaturation ?? 0).toFixed(1)),
        xpLevel: this.bot?.experience?.level ?? 0,
        xpProgress: this.bot?.experience?.progress ?? 0,
        ping: this.bot?.player?.ping ?? null,
        timeOfDay: this.bot?.time?.timeOfDay ?? null,
        isRaining: Boolean(this.bot?.isRaining),
        dimension: this.bot?.game?.dimension || '—',
        gamemode: this.bot?.game?.gameMode || '—',
        position: pos ? { x: Number(pos.x.toFixed(1)), y: Number(pos.y.toFixed(1)), z: Number(pos.z.toFixed(1)) } : null
      },
      players: this.getPlayersSnapshot(),
      coordinator: this.coordinator.getState(),
      modules: Array.from(this.modules.values()).map((m) => m.serialize()),
      inventory: this.getInventorySnapshot(),
      radar: this.getRadarSnapshot(),
      waypoints: Array.from(this.waypoints.values()),
      macro: this.macro.getState(),
      metrics: { ...this.metrics },
      rates: this.getHourlyRates(),
      rateHistory: this.rateHistory,
      logs: this.logs.slice(-100)
    };
  }
}

module.exports = { BotSession };
