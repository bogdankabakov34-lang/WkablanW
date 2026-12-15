'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const { Vec3 } = require('vec3');

const { BotManager } = require('./core/BotManager');
const { SUPPORTED_VERSIONS } = require('./core/versionCompat');
const { MODULE_CATEGORIES } = require('./modules');
const { BUILTIN_PRESETS } = require('./core/Presets');

function createAppServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const manager = new BotManager({
    startWithDemo: options.startWithDemo ?? (process.env.NO_DEMO !== '1')
  });

  app.use(express.json({ limit: '2mb' }));

  // Открытые заголовки для удобной работы в локальной сети, OBS Browser Source и iframe-превью
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  function broadcastNow() {
    for (const client of wss.clients) {
      if (client.readyState !== 1) continue;
      try {
        const state = manager.getGlobalState(client._subscribedBotId);
        client.send(JSON.stringify({ type: 'state', data: state }));
      } catch {}
    }
  }

  // ===== REST API =====

  app.get('/api/meta', (_req, res) => {
    res.json({
      name: 'VortexPvE',
      version: '2.0.0',
      supportedVersions: SUPPORTED_VERSIONS,
      categories: MODULE_CATEGORIES,
      presets: BUILTIN_PRESETS
    });
  });

  app.get('/api/state', (req, res) => {
    const botId = req.query.botId || undefined;
    res.json(manager.getGlobalState(botId));
  });

  app.post('/api/bots', (req, res) => {
    const body = req.body || {};
    try {
      let session;
      if (body.simulator) {
        session = manager.createDemoBot({
          username: body.username || `DemoBot_${Date.now().toString().slice(-3)}`,
          version: body.version || '1.21.4',
          preset: body.preset || 'all_in_one'
        });
      } else {
        if (!body.host || !body.username) {
          return res.status(400).json({ error: 'Укажите адрес сервера (host) и ник бота (username)' });
        }
        session = manager.createRealBot({
          host: String(body.host).trim(),
          port: Number(body.port) || 25565,
          username: String(body.username).trim(),
          version: body.version || 'auto',
          auth: body.auth === 'microsoft' ? 'microsoft' : 'offline',
          preset: body.preset || null,
          autoConnect: body.autoConnect !== false
        });
      }
      broadcastNow();
      res.status(201).json({ id: session.id, state: manager.getGlobalState(session.id) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/bots/:id/select', (req, res) => {
    const ok = manager.setActiveBot(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Бот не найден' });
    broadcastNow();
    res.json(manager.getGlobalState(req.params.id));
  });

  app.post('/api/bots/:id/connect', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    bot.connect();
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/disconnect', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    bot.disconnect('Отключён из Web-панели');
    broadcastNow();
    res.json({ ok: true });
  });

  app.delete('/api/bots/:id', (req, res) => {
    const ok = manager.removeBot(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Бот не найден' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState() });
  });

  app.post('/api/bots/:id/modules/:moduleId', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const mod = bot.modules.get(req.params.moduleId);
    if (!mod) return res.status(404).json({ error: 'Модуль не найден' });

    const { enabled, settings } = req.body || {};
    if (settings && typeof settings === 'object') {
      mod.updateSettings(settings);
    }
    if (typeof enabled === 'boolean') {
      mod.setEnabled(enabled, bot);
      bot.log('info', `[${mod.name}] ${enabled ? 'ВКЛЮЧЁН' : 'ВЫКЛЮЧЕН'}`);
    }
    broadcastNow();
    res.json({ ok: true, module: mod.serialize() });
  });

  app.post('/api/bots/:id/preset', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const ok = bot.applyPreset(req.body?.presetId);
    if (!ok) return res.status(404).json({ error: 'Пресет не найден' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  app.post('/api/bots/:id/stop-all', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    bot.stopAllTasks();
    bot.log('warn', 'Экстренная остановка всех задач фарма!');
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/chat', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ error: 'Пустое сообщение' });
    bot.sendChat(message);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/move', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const { x, y, z } = req.body || {};
    if (typeof x !== 'number' || typeof z !== 'number') {
      return res.status(400).json({ error: 'Укажите координаты x и z' });
    }
    const curY = y ?? bot.getSnapshot().vitals.position?.y ?? 64;
    bot.moveNear(new Vec3(x, curY, z), 1);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/waypoints', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const { name, x, y, z } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Укажите имя точки' });
    const pos = bot.getSnapshot().vitals.position || { x: 0, y: 64, z: 0 };
    const wp = bot.setWaypoint(
      name,
      x !== undefined && x !== '' ? Number(x) : pos.x,
      y !== undefined && y !== '' ? Number(y) : pos.y,
      z !== undefined && z !== '' ? Number(z) : pos.z
    );
    broadcastNow();
    res.json({ ok: true, waypoint: wp });
  });

  app.delete('/api/bots/:id/waypoints/:name', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    bot.deleteWaypoint(req.params.name);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/waypoints/:name/goto', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const wp = bot.getWaypoint(req.params.name);
    if (!wp) return res.status(404).json({ error: 'Точка не найдена' });
    bot.moveNear(new Vec3(wp.x, wp.y, wp.z), 1.5);
    bot.log('info', `[Навигация] Иду к точке "${wp.name}" (${wp.x}, ${wp.y}, ${wp.z})`);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/inventory/drop', async (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    try {
      const ok = await bot.dropSlot(req.body?.slot);
      broadcastNow();
      res.json({ ok });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/bots/:id/inventory/equip', async (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    try {
      const ok = await bot.equipSlot(req.body?.slot, req.body?.destination || 'hand');
      broadcastNow();
      res.json({ ok });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/bots/:id/macro', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const { action, steps, loop } = req.body || {};
    if (Array.isArray(steps)) {
      bot.macro.setSteps(steps, loop);
    }
    if (action === 'start') bot.macro.start();
    if (action === 'stop') bot.macro.stop();
    broadcastNow();
    res.json({ ok: true, macro: bot.macro.getState() });
  });

  app.get('/api/bots/:id/profile', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    res.json(bot.exportProfile());
  });

  app.post('/api/bots/:id/profile', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Бот не найден' });
    const ok = bot.importProfile(req.body);
    if (!ok) return res.status(400).json({ error: 'Некорректный формат профиля JSON' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  // ===== Командные операции на весь отряд (Swarm Mode) =====

  app.post('/api/swarm/preset', (req, res) => {
    const presetId = req.body?.presetId;
    let count = 0;
    for (const session of manager.sessions.values()) {
      if (session.applyPreset(presetId)) count++;
    }
    broadcastNow();
    res.json({ ok: true, appliedCount: count });
  });

  app.post('/api/swarm/stop-all', (_req, res) => {
    for (const session of manager.sessions.values()) {
      session.stopAllTasks();
    }
    broadcastNow();
    res.json({ ok: true });
  });

  // ===== WebSocket поток телеметрии (2 FPS) =====

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    ws._subscribedBotId = url.searchParams.get('botId') || undefined;

    ws.send(JSON.stringify({
      type: 'state',
      data: manager.getGlobalState(ws._subscribedBotId)
    }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribe') {
          ws._subscribedBotId = msg.botId || undefined;
          ws.send(JSON.stringify({
            type: 'state',
            data: manager.getGlobalState(ws._subscribedBotId)
          }));
        }
      } catch {}
    });
  });

  const pushInterval = setInterval(broadcastNow, 500);

  function close() {
    clearInterval(pushInterval);
    manager.shutdown();
    wss.close();
    return new Promise((resolve) => server.close(resolve));
  }

  return { app, server, wss, manager, close };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const instance = createAppServer();

  instance.server.listen(PORT, HOST, () => {
    console.log(`\n⚡ VortexPvE Minecraft Automation Suite запущен!`);
    console.log(`   ➜ Панель управления: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    console.log(`   ➜ OBS HUD Overlay:   http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/overlay.html\n`);
  });

  const graceful = async () => {
    console.log('\nОстанавливаю VortexPvE...');
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', graceful);
  process.on('SIGTERM', graceful);
}

module.exports = { createAppServer };
