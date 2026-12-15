'use strict';

const EventEmitter = require('events');
const { createVersionCompat } = require('./versionCompat');
const { ActionCoordinator } = require('./ActionCoordinator');
const { createAllModules } = require('../modules');
const { getPresetById } = require('./Presets');
const { MacroRunner } = require('./MacroRunner');

/**
 * Встроенный PvE-симулятор (Demo-режим) для мгновенного тестирования Web-панели,
 * радара, 24 модулей, пресетов, макросов и OBS HUD без запущенного Minecraft-сервера.
 */
class SimulatorSession extends EventEmitter {
  constructor(id, config = {}) {
    super();
    this.id = id;
    this.isSimulator = true;
    this.config = {
      host: 'demo.vortex.local',
      port: 25565,
      username: config.username || 'DemoFarmer_Pro',
      version: config.version || '1.21.4',
      auth: 'offline'
    };

    this.username = this.config.username;
    this.status = 'online';
    this.statusMessage = 'Симуляция PvE (Demo 1.21.4)';
    this.detectedVersion = this.config.version;
    this.compat = createVersionCompat(this.detectedVersion);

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
    this.rateHistory = [];
    this._windowCounts = { blocks: 0, kills: 0, crops: 0, stored: 0 };
    this.activePreset = null;

    // Виртуальный мир симулятора
    this.simPos = { x: 120.5, y: -58.0, z: -42.5, yaw: 0.4 };
    this.simGoal = null;
    this.simVitals = {
      health: 19.5,
      food: 18,
      saturation: 12.4,
      xpLevel: 42,
      xpProgress: 0.35
    };

    this.simEntities = this._createInitialEntities();
    this.simPois = [
      { kind: 'chest', label: 'Сундук склада #1', x: 112, y: -58, z: -46 },
      { kind: 'chest', label: 'Сундук склада #2', x: 112, y: -58, z: -44 },
      { kind: 'ore', label: 'deepslate_diamond_ore', x: 132, y: -58, z: -36 },
      { kind: 'ore', label: 'deepslate_diamond_ore', x: 133, y: -58, z: -35 },
      { kind: 'ore', label: 'deepslate_gold_ore', x: 126, y: -58, z: -52 },
      { kind: 'ore', label: 'deepslate_iron_ore', x: 116, y: -58, z: -32 },
      { kind: 'ore', label: 'ancient_debris', x: 138, y: -58, z: -48 }
    ];

    this.simSlots = this._createInitialInventory();
    this.simArmor = {
      head: { slot: 5, name: 'netherite_helmet', displayName: 'Незеритовый шлем', count: 1, maxDurability: 407, remainingDurability: 382, enchants: { protection: 4, mending: 1, unbreaking: 3 } },
      torso: { slot: 6, name: 'netherite_chestplate', displayName: 'Незеритовый нагрудник', count: 1, maxDurability: 592, remainingDurability: 540, enchants: { protection: 4, mending: 1, unbreaking: 3 } },
      legs: { slot: 7, name: 'netherite_leggings', displayName: 'Незеритовые поножи', count: 1, maxDurability: 555, remainingDurability: 518, enchants: { protection: 4, mending: 1 } },
      feet: { slot: 8, name: 'netherite_boots', displayName: 'Незеритовые ботинки', count: 1, maxDurability: 481, remainingDurability: 459, enchants: { protection: 4, feather_falling: 4, mending: 1 } }
    };
    this.simOffhand = { slot: 45, name: 'totem_of_undying', displayName: 'Тотем бессмертия', count: 1, maxDurability: null, remainingDurability: null, enchants: {} };
    this.simHeldSlot = 36;

    // Стартовые точки маршрута
    this.setWaypoint('home', 114, -58, -44);
    this.setWaypoint('storage', 112, -58, -45);
    this.setWaypoint('mobfarm', 129, -58, -40);
    this.setWaypoint('mine', 135, -58, -36);

    // Применяем пресет "Полный комбайн" по умолчанию
    this.applyPreset(config.preset || 'all_in_one');
    this.log('system', 'Запущен встроенный PvE-симулятор (Demo). Вы можете тестировать все 24 модуля, радар, пресеты, макросы и OBS HUD или подключить реальный сервер!');

    this._tickTimer = setInterval(() => this._simStep(), 600);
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

  _createInitialEntities() {
    return [
      { id: 101, name: 'zombie', type: 'hostile', x: 126, y: -58, z: -39, hp: 20 },
      { id: 102, name: 'skeleton', type: 'hostile', x: 129, y: -58, z: -46, hp: 20 },
      { id: 103, name: 'creeper', type: 'hostile', x: 117, y: -58, z: -37, hp: 20 },
      { id: 104, name: 'spider', type: 'hostile', x: 124, y: -58, z: -50, hp: 16 },
      { id: 105, name: 'cow', type: 'passive', x: 109, y: -58, z: -38, hp: 10 },
      { id: 106, name: 'sheep', type: 'passive', x: 108, y: -58, z: -41, hp: 8 },
      { id: 107, name: 'item', type: 'item', x: 123, y: -58, z: -41, hp: 1 },
      { id: 108, name: 'experience_orb', type: 'xp', x: 122, y: -58, z: -43, hp: 1 },
      { id: 109, name: 'YouTuber_Host', type: 'player', x: 114, y: -58, z: -48, hp: 20 }
    ];
  }

  _createInitialInventory() {
    const slots = new Array(36).fill(null);
    const put = (idx, item) => { slots[idx] = { slot: idx + 9, ...item }; };
    // Хотбар (индексы 27..35 = слоты 36..44)
    put(27, { name: 'netherite_sword', displayName: 'Незеритовый меч', count: 1, maxDurability: 2031, remainingDurability: 1940, enchants: { sharpness: 5, looting: 3, sweeping_edge: 3, mending: 1 } });
    put(28, { name: 'netherite_pickaxe', displayName: 'Незеритовая кирка', count: 1, maxDurability: 2031, remainingDurability: 1810, enchants: { efficiency: 5, fortune: 3, unbreaking: 3, mending: 1 } });
    put(29, { name: 'netherite_axe', displayName: 'Незеритовый топор', count: 1, maxDurability: 2031, remainingDurability: 1995, enchants: { efficiency: 5, mending: 1 } });
    put(30, { name: 'bow', displayName: 'Лук', count: 1, maxDurability: 384, remainingDurability: 350, enchants: { power: 5, infinity: 1, flame: 1 } });
    put(31, { name: 'golden_carrot', displayName: 'Золотая морковь', count: 48, maxDurability: null, remainingDurability: null, enchants: {} });
    put(32, { name: 'torch', displayName: 'Факел', count: 64, maxDurability: null, remainingDurability: null, enchants: {} });
    put(33, { name: 'fishing_rod', displayName: 'Удочка', count: 1, maxDurability: 64, remainingDurability: 58, enchants: { luck_of_the_sea: 3, lure: 3, mending: 1 } });
    put(34, { name: 'water_bucket', displayName: 'Ведро воды', count: 1, maxDurability: null, remainingDurability: null, enchants: {} });
    put(35, { name: 'golden_apple', displayName: 'Золотое яблоко', count: 12, maxDurability: null, remainingDurability: null, enchants: {} });
    // Ресурсы
    put(0, { name: 'diamond', displayName: 'Алмаз', count: 27, maxDurability: null, remainingDurability: null, enchants: {} });
    put(1, { name: 'raw_iron', displayName: 'Рудное железо', count: 52, maxDurability: null, remainingDurability: null, enchants: {} });
    put(2, { name: 'raw_gold', displayName: 'Рудное золото', count: 31, maxDurability: null, remainingDurability: null, enchants: {} });
    put(3, { name: 'wheat', displayName: 'Пшеница', count: 44, maxDurability: null, remainingDurability: null, enchants: {} });
    put(4, { name: 'gunpowder', displayName: 'Порох', count: 19, maxDurability: null, remainingDurability: null, enchants: {} });
    put(5, { name: 'bone', displayName: 'Кость', count: 34, maxDurability: null, remainingDurability: null, enchants: {} });
    put(6, { name: 'arrow', displayName: 'Стрела', count: 64, maxDurability: null, remainingDurability: null, enchants: {} });
    put(7, { name: 'totem_of_undying', displayName: 'Тотем бессмертия', count: 1, maxDurability: null, remainingDurability: null, enchants: {} });
    put(8, { name: 'coal', displayName: 'Уголь', count: 64, maxDurability: null, remainingDurability: null, enchants: {} });
    return slots;
  }

  _addSimItem(name, displayName, count) {
    const existing = this.simSlots.find((s) => s && s.name === name && s.count < 64);
    if (existing) {
      existing.count = Math.min(64, existing.count + count);
      return;
    }
    const emptyIdx = this.simSlots.findIndex((s) => !s);
    if (emptyIdx !== -1) {
      this.simSlots[emptyIdx] = {
        slot: emptyIdx + 9,
        name,
        displayName,
        count: Math.min(64, count),
        maxDurability: null,
        remainingDurability: null,
        enchants: {}
      };
    }
  }

  _simStep() {
    if (this.status !== 'online') return;

    // 1. Плавное движение сущностей в мире
    for (const e of this.simEntities) {
      if (e.type === 'hostile' || e.type === 'passive') {
        e.x += (Math.random() - 0.5) * 1.1;
        e.z += (Math.random() - 0.5) * 1.1;
        // Держим в радиусе 22 блоков от центра фермы
        if (Math.hypot(e.x - 120, e.z + 42) > 22) {
          e.x += (120 - e.x) * 0.12;
          e.z += (-42 - e.z) * 0.12;
        }
      }
    }

    // 2. Движение бота к цели (если задана кликом на радаре или модулем)
    if (this.simGoal) {
      const dx = this.simGoal.x - this.simPos.x;
      const dz = this.simGoal.z - this.simPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.8) {
        const step = Math.min(1.4, dist);
        this.simPos.x += (dx / dist) * step;
        this.simPos.z += (dz / dist) * step;
        this.simPos.yaw = Math.atan2(-dx, dz);
      } else {
        this.simGoal = null;
      }
    }

    // 3. Обновляем базовые модули выживания
    const eatMod = this.modules.get('auto_eat');
    const totemMod = this.modules.get('auto_totem');
    const armorMod = this.modules.get('auto_armor');
    const fleeMod = this.modules.get('auto_flee');
    const killMod = this.modules.get('pve_killaura');
    const mineMod = this.modules.get('auto_mine');
    const oreMod = this.modules.get('ore_vein_miner');
    const cropMod = this.modules.get('crop_farmer');
    const treeMod = this.modules.get('tree_chopper');
    const fishMod = this.modules.get('auto_fisher');
    const depositMod = this.modules.get('auto_deposit');
    const lootMod = this.modules.get('auto_loot');
    const xpMod = this.modules.get('xp_mending');

    // Небольшой расход голода
    if (Math.random() < 0.12) this.simVitals.food = Math.max(10, this.simVitals.food - 1);
    if (eatMod?.enabled) {
      if (this.simVitals.food <= eatMod.settings.hungerThreshold || this.simVitals.health < 18) {
        this.simVitals.food = 20;
        this.simVitals.health = Math.min(20, this.simVitals.health + 2.5);
        eatMod.incStat('mealsEaten', 1);
        eatMod.statusText = 'Съел Золотую морковь';
        this.recordMetric('meals', 1);
      } else {
        eatMod.statusText = `Сытость OK (${this.simVitals.food}/20, HP ${Math.round(this.simVitals.health)})`;
      }
    }
    if (totemMod?.enabled) totemMod.statusText = 'Тотем активен (запас: 2)';
    if (armorMod?.enabled) armorMod.statusText = 'Незерит Защита IV (4/4)';
    if (fleeMod?.enabled) fleeMod.statusText = `Мониторинг (HP ${Math.round(this.simVitals.health)})`;
    if (xpMod?.enabled) xpMod.statusText = 'Починка активна (96%)';

    // 4. Активные сценарии фарма по включённым модулям
    let busyTask = 'Ожидание команд';

    // PvE KillAura
    if (killMod?.enabled) {
      const hostile = this.simEntities.find((e) => e.type === 'hostile');
      if (hostile) {
        const dist = Math.hypot(hostile.x - this.simPos.x, hostile.z - this.simPos.z);
        if (dist > 3.5 && !this.simGoal) {
          this.simGoal = { x: hostile.x, z: hostile.z };
        }
        busyTask = `PvE Бой: ${hostile.name} (${dist.toFixed(1)}м)`;
        killMod.statusText = `Цель: ${hostile.name} (${dist.toFixed(1)}м)`;
        if (dist <= 5.5) {
          this.simHeldSlot = 36;
          hostile.hp -= 10;
          killMod.incStat('hits', 1);
          this.recordMetric('hits', 1);
          if (Math.random() < 0.25) this.simVitals.health = Math.max(13, this.simVitals.health - 1.5);
          if (hostile.hp <= 0) {
            killMod.incStat('kills', 1);
            this.recordMetric('kills', 1);
            this.metrics.xpGained += 12;
            this.simVitals.xpProgress += 0.14;
            if (this.simVitals.xpProgress >= 1) {
              this.simVitals.xpProgress -= 1;
              this.simVitals.xpLevel += 1;
            }
            const drops = {
              zombie: ['iron_ingot', 'Железный слиток'],
              skeleton: ['bone', 'Кость'],
              creeper: ['gunpowder', 'Порох'],
              spider: ['string', 'Нить']
            };
            const d = drops[hostile.name] || ['bone', 'Кость'];
            this._addSimItem(d[0], d[1], 2);
            this.log('info', `[PvE KillAura] Убит ${hostile.name} (Добыча III -> +2 ${d[1]}, +12 XP)`);
            // Спавним нового моба на периметре
            const angle = Math.random() * Math.PI * 2;
            hostile.x = 120 + Math.cos(angle) * (10 + Math.random() * 8);
            hostile.z = -42 + Math.sin(angle) * (10 + Math.random() * 8);
            hostile.hp = 20;
          }
        }
      }
    }

    // Ore VeinMiner / AutoMine
    if (oreMod?.enabled || mineMod?.enabled) {
      if (Math.random() < 0.72) {
        this.simHeldSlot = 37;
        const orePool = [
          ['diamond', 'Алмаз', 2],
          ['raw_iron', 'Рудное железо', 3],
          ['raw_gold', 'Рудное золото', 2],
          ['coal', 'Уголь', 4],
          ['redstone', 'Редстоун', 5]
        ];
        const pick = orePool[Math.floor(Math.random() * orePool.length)];
        if (oreMod?.enabled && Math.random() < 0.55) {
          this._addSimItem(pick[0], pick[1], pick[2]);
          oreMod.incStat('oresMined', 1);
          oreMod.statusText = `Жила: ${pick[1]} (+${pick[2]} Удача III)`;
          this.recordMetric('oresMined', 1);
          this.recordMetric('blocksMined', 1);
          if (busyTask === 'Ожидание команд') busyTask = `VeinMiner: ${pick[1]}`;
        }
        if (mineMod?.enabled) {
          mineMod.incStat('blocksMined', 2);
          mineMod.statusText = `Туннель ${mineMod.settings.mode} (Y=${Math.round(this.simPos.y)})`;
          this.recordMetric('blocksMined', 2);
          if (busyTask === 'Ожидание команд') busyTask = `Авто-шахта (${mineMod.settings.mode})`;
        }
      }
    }

    // Crop Farmer
    if (cropMod?.enabled && Math.random() < 0.55) {
      cropMod.incStat('harvested', 3);
      cropMod.incStat('replanted', 3);
      cropMod.statusText = 'Сбор & пересадка пшеницы/моркови';
      this._addSimItem('wheat', 'Пшеница', 3);
      this.recordMetric('cropsHarvested', 3);
      if (busyTask === 'Ожидание команд') busyTask = 'Авто-ферма культур';
    }

    // Tree Chopper
    if (treeMod?.enabled && Math.random() < 0.5) {
      this.simHeldSlot = 38;
      treeMod.incStat('logsChopped', 2);
      treeMod.incStat('saplingsPlanted', 1);
      treeMod.statusText = 'Вырубка дуба + посадка саженца';
      this._addSimItem('oak_log', 'Дубовое бревно', 2);
      this.recordMetric('blocksMined', 2);
      if (busyTask === 'Ожидание команд') busyTask = 'Авто-лесоруб';
    }

    // Auto Fisher
    if (fishMod?.enabled && Math.random() < 0.35) {
      this.simHeldSlot = 42;
      fishMod.incStat('catches', 1);
      const catches = [
        ['cod', 'Сырая треска'],
        ['enchanted_book', 'Зачарованная книга'],
        ['name_tag', 'Бирка'],
        ['salmon', 'Сырой лосось']
      ];
      const c = catches[Math.floor(Math.random() * catches.length)];
      this._addSimItem(c[0], c[1], 1);
      fishMod.statusText = `Улов #${fishMod.stats.catches}: ${c[1]}`;
      this.recordMetric('fishCaught', 1);
      if (busyTask === 'Ожидание команд') busyTask = `Рыбалка (${c[1]})`;
    }

    // Auto Loot
    if (lootMod?.enabled) {
      lootMod.incStat('pickups', 1);
      lootMod.statusText = 'Сбор лута и XP активен';
    }

    // Auto Deposit при заполнении
    const fillPct = Math.round(this.getInventoryFillRatio() * 100);
    if (depositMod?.enabled) {
      if (fillPct >= depositMod.settings.fillThresholdPct) {
        let deposited = 0;
        for (let i = 0; i < 27; i++) {
          const item = this.simSlots[i];
          if (item && item.name !== 'arrow' && item.name !== 'totem_of_undying') {
            deposited += item.count;
            this.simSlots[i] = null;
          }
        }
        depositMod.incStat('itemsStored', deposited);
        depositMod.incStat('trips', 1);
        this.recordMetric('itemsStored', deposited);
        depositMod.statusText = `Сложено в сундук: ${deposited} предм.`;
        this.log('info', `[AutoDeposit] Склад пополнен: +${deposited} предметов в Сундук #1`);
        busyTask = `Разгрузка в сундук (+${deposited})`;
      } else {
        depositMod.statusText = `Инвентарь ${fillPct}% / ${depositMod.settings.fillThresholdPct}%`;
      }
    }

    this.coordinator.acquire('sim_engine', 50, busyTask, 5000);
  }

  log(level, text) {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      level,
      text: String(text)
    };
    this.logs.push(entry);
    if (this.logs.length > 250) this.logs.shift();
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
    this.status = 'online';
    this.statusMessage = 'Симуляция PvE (Demo 1.21.4)';
    this.log('system', 'Демо-симулятор возобновлён');
  }

  disconnect() {
    this.macro.stop();
    this.status = 'disconnected';
    this.statusMessage = 'Симуляция на паузе';
    this.log('system', 'Демо-симулятор поставлен на паузу');
  }

  destroy() {
    this.macro.stop();
    if (this._tickTimer) clearInterval(this._tickTimer);
    if (this._historyTimer) clearInterval(this._historyTimer);
  }

  moveNear(pos) {
    if (!pos) return;
    this.simGoal = { x: Number(pos.x), z: Number(pos.z) };
    this.log('info', `[Навигация] Движение к (${Math.round(pos.x)}, ${Math.round(pos.y ?? this.simPos.y)}, ${Math.round(pos.z)})`);
  }

  stopPathfinding() {
    this.simGoal = null;
  }

  getInventoryFillRatio() {
    const used = this.simSlots.filter(Boolean).length;
    return used / 36;
  }

  setWaypoint(name, x, y, z) {
    const key = String(name).trim().toLowerCase();
    if (!key) return null;
    const wp = { name: key, x: Math.round(Number(x)), y: Math.round(Number(y)), z: Math.round(Number(z)) };
    this.waypoints.set(key, wp);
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
    this.log('chat', `<YouTuber_Host> ${text}`);
    // Поддерживаем все чат-команды прямо в демо!
    const cmdMod = this.modules.get('chat_commander');
    if (cmdMod?.enabled) {
      cmdMod.onEvent('chat', ['YouTuber_Host', String(text)], this);
    }
  }

  async dropSlot(slotIndex) {
    const idx = Number(slotIndex) - 9;
    if (idx < 0 || idx >= this.simSlots.length || !this.simSlots[idx]) return false;
    const item = this.simSlots[idx];
    this.simSlots[idx] = null;
    this.log('info', `[Инвентарь] Выброшен стек: ${item.displayName} x${item.count}`);
    return true;
  }

  async equipSlot(slotIndex) {
    const idx = Number(slotIndex) - 9;
    if (idx < 0 || idx >= this.simSlots.length || !this.simSlots[idx]) return false;
    this.simHeldSlot = Number(slotIndex);
    this.log('info', `[Инвентарь] Взято в руку: ${this.simSlots[idx].displayName}`);
    return true;
  }

  stopAllTasks() {
    this.macro.stop();
    this.simGoal = null;
    for (const mod of this.modules.values()) {
      if (mod.category !== 'survival' && mod.id !== 'anti_afk' && mod.id !== 'chat_commander') {
        mod.setEnabled(false, this);
      }
    }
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
    this.log('system', 'Профиль успешно импортирован!');
    return true;
  }

  getEnabledModuleNames() {
    return Array.from(this.modules.values()).filter((m) => m.enabled).map((m) => m.name);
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
    const heldIdx = this.simHeldSlot - 9;
    return {
      id: this.id,
      isSimulator: true,
      username: this.username,
      config: { ...this.config },
      status: this.status,
      statusMessage: this.statusMessage,
      detectedVersion: this.detectedVersion,
      activePreset: this.activePreset,
      vitals: {
        health: Number(this.simVitals.health.toFixed(1)),
        maxHealth: 20,
        food: this.simVitals.food,
        saturation: this.simVitals.saturation,
        xpLevel: this.simVitals.xpLevel,
        xpProgress: this.simVitals.xpProgress,
        dimension: 'overworld',
        gamemode: 'survival',
        position: {
          x: Number(this.simPos.x.toFixed(1)),
          y: Number(this.simPos.y.toFixed(1)),
          z: Number(this.simPos.z.toFixed(1))
        }
      },
      coordinator: this.coordinator.getState(),
      modules: Array.from(this.modules.values()).map((m) => m.serialize()),
      inventory: {
        fillPct: Math.round(this.getInventoryFillRatio() * 100),
        held: this.simSlots[heldIdx] || null,
        offhand: this.simOffhand,
        armor: this.simArmor,
        slots: this.simSlots
      },
      radar: {
        bot: {
          x: Number(this.simPos.x.toFixed(1)),
          y: Number(this.simPos.y.toFixed(1)),
          z: Number(this.simPos.z.toFixed(1)),
          yaw: this.simPos.yaw
        },
        goal: this.simGoal ? {
          dx: Number((this.simGoal.x - this.simPos.x).toFixed(1)),
          dz: Number((this.simGoal.z - this.simPos.z).toFixed(1))
        } : null,
        entities: this.simEntities.map((e) => ({
          id: e.id,
          name: e.name,
          type: e.type,
          dx: Number((e.x - this.simPos.x).toFixed(1)),
          dy: Number((e.y - this.simPos.y).toFixed(1)),
          dz: Number((e.z - this.simPos.z).toFixed(1))
        })),
        pois: this.simPois.map((p) => ({
          kind: p.kind,
          label: p.label,
          dx: Number((p.x - this.simPos.x).toFixed(1)),
          dz: Number((p.z - this.simPos.z).toFixed(1))
        })),
        waypoints: Array.from(this.waypoints.values())
      },
      waypoints: Array.from(this.waypoints.values()),
      macro: this.macro.getState(),
      metrics: { ...this.metrics },
      rates: this.getHourlyRates(),
      rateHistory: this.rateHistory,
      logs: this.logs.slice(-80)
    };
  }
}

module.exports = { SimulatorSession };
