'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const mcp = require('minecraft-protocol');
const { Vec3 } = require('vec3');

const { BotManager } = require('./core/BotManager');
const { SUPPORTED_VERSIONS } = require('./core/versionCompat');
const { MODULE_CATEGORIES } = require('./modules');
const { BUILTIN_PRESETS } = require('./core/Presets');

function extractMotd(desc) {
  if (!desc) return '';
  if (typeof desc === 'string') return desc.replace(/§[0-9a-fk-or]/gi, '');
  let out = desc.text || '';
  if (Array.isArray(desc.extra)) {
    out += desc.extra.map((e) => (typeof e === 'string' ? e : (e.text || ''))).join('');
  }
  return out.replace(/§[0-9a-fk-or]/gi, '').trim();
}

function createAppServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const manager = new BotManager({ configFile: options.configFile });

  app.use(express.json({ limit: '2mb' }));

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
      version: '2.1.0',
      supportedVersions: SUPPORTED_VERSIONS,
      categories: MODULE_CATEGORIES,
      presets: BUILTIN_PRESETS
    });
  });

  app.get('/api/state', (req, res) => {
    res.json(manager.getGlobalState(req.query.botId || undefined));
  });

  // Реальный пинг Minecraft-сервера (MOTD, версия, онлайн, задержка ms)
  app.post('/api/ping', async (req, res) => {
    const host = String(req.body?.host || 'localhost').trim();
    const port = Number(req.body?.port) || 25565;
    if (!host) return res.status(400).json({ error: 'Укажите адрес сервера' });
    try {
      const started = Date.now();
      const result = await mcp.ping({ host, port, closeTimeout: 4000 });
      res.json({
        online: true,
        host,
        port,
        latencyMs: typeof result.latency === 'number' ? Math.round(result.latency) : (Date.now() - started),
        version: result.version?.name || 'unknown',
        protocol: result.version?.protocol ?? null,
        playersOnline: result.players?.online ?? 0,
        playersMax: result.players?.max ?? 0,
        motd: extractMotd(result.description)
      });
    } catch (err) {
      res.json({
        online: false,
        host,
        port,
        error: err.message || 'Сервер не отвечает'
      });
    }
  });

  // Сохранённые серверы
  app.post('/api/servers', (req, res) => {
    const { name, host, port, version } = req.body || {};
    if (!host) return res.status(400).json({ error: 'Укажите IP/домен сервера' });
    const entry = manager.addSavedServer({ name, host, port, version });
    broadcastNow();
    res.status(201).json({ ok: true, server: entry, state: manager.getGlobalState() });
  });

  app.delete('/api/servers/:id', (req, res) => {
    manager.removeSavedServer(req.params.id);
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState() });
  });

  // Управление аккаунтами/ботами
  app.post('/api/bots', (req, res) => {
    const body = req.body || {};
    if (!body.host || !body.username) {
      return res.status(400).json({ error: 'Укажите адрес сервера (host) и ник аккаунта (username)' });
    }
    try {
      const session = manager.createRealBot({
        host: String(body.host).trim(),
        port: Number(body.port) || 25565,
        username: String(body.username).trim(),
        version: body.version || 'auto',
        auth: body.auth === 'microsoft' ? 'microsoft' : 'offline',
        preset: body.preset || null,
        autoConnect: body.autoConnect !== false
      });
      broadcastNow();
      res.status(201).json({ id: session.id, state: manager.getGlobalState(session.id) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put('/api/bots/:id/config', (req, res) => {
    const bot = manager.updateBotConfig(req.params.id, req.body || {});
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  app.post('/api/bots/:id/select', (req, res) => {
    if (!manager.setActiveBot(req.params.id)) return res.status(404).json({ error: 'Аккаунт не найден' });
    broadcastNow();
    res.json(manager.getGlobalState(req.params.id));
  });

  app.post('/api/bots/:id/connect', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    if (req.body && Object.keys(req.body).length > 0) {
      manager.updateBotConfig(bot.id, req.body);
    }
    bot.connect();
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  app.post('/api/bots/:id/disconnect', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    bot.disconnect('Отключён пользователем');
    broadcastNow();
    res.json({ ok: true });
  });

  app.delete('/api/bots/:id', (req, res) => {
    if (!manager.removeBot(req.params.id)) return res.status(404).json({ error: 'Аккаунт не найден' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState() });
  });

  app.post('/api/bots/:id/control', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    const { control, pressed, action, username } = req.body || {};
    let ok = false;
    if (control) ok = bot.setManualControl(control, pressed);
    else if (action) ok = bot.manualAction(action, { username });
    broadcastNow();
    res.json({ ok });
  });

  app.post('/api/bots/:id/modules/:moduleId', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    const mod = bot.modules.get(req.params.moduleId);
    if (!mod) return res.status(404).json({ error: 'Модуль не найден' });

    const { enabled, settings } = req.body || {};
    if (settings && typeof settings === 'object') mod.updateSettings(settings);
    if (typeof enabled === 'boolean') {
      mod.setEnabled(enabled, bot);
      bot.log('info', `[${mod.name}] ${enabled ? 'ВКЛ' : 'ВЫКЛ'}`);
    }
    broadcastNow();
    res.json({ ok: true, module: mod.serialize() });
  });

  app.post('/api/bots/:id/preset', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    if (!bot.applyPreset(req.body?.presetId)) return res.status(404).json({ error: 'Пресет не найден' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  app.post('/api/bots/:id/stop-all', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    bot.stopAllTasks();
    bot.log('warn', 'Экстренная остановка всех задач фарма!');
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/chat', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ error: 'Пустое сообщение' });
    bot.sendChat(message);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/move', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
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
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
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
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    bot.deleteWaypoint(req.params.name);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/waypoints/:name/goto', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    const wp = bot.getWaypoint(req.params.name);
    if (!wp) return res.status(404).json({ error: 'Точка не найдена' });
    bot.moveNear(new Vec3(wp.x, wp.y, wp.z), 1.5);
    bot.log('info', `[Навигация] Иду к точке "${wp.name}" (${wp.x}, ${wp.y}, ${wp.z})`);
    broadcastNow();
    res.json({ ok: true });
  });

  app.post('/api/bots/:id/inventory/drop', async (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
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
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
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
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    const { action, steps, loop } = req.body || {};
    if (Array.isArray(steps)) bot.macro.setSteps(steps, loop);
    if (action === 'start') bot.macro.start();
    if (action === 'stop') bot.macro.stop();
    broadcastNow();
    res.json({ ok: true, macro: bot.macro.getState() });
  });

  app.get('/api/bots/:id/profile', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    res.json(bot.exportProfile());
  });

  app.post('/api/bots/:id/profile', (req, res) => {
    const bot = manager.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: 'Аккаунт не найден' });
    if (!bot.importProfile(req.body)) return res.status(400).json({ error: 'Некорректный JSON профиля' });
    broadcastNow();
    res.json({ ok: true, state: manager.getGlobalState(bot.id) });
  });

  app.post('/api/swarm/preset', (req, res) => {
    let count = 0;
    for (const s of manager.sessions.values()) {
      if (s.applyPreset(req.body?.presetId)) count++;
    }
    broadcastNow();
    res.json({ ok: true, appliedCount: count });
  });

  app.post('/api/swarm/stop-all', (_req, res) => {
    for (const s of manager.sessions.values()) s.stopAllTasks();
    broadcastNow();
    res.json({ ok: true });
  });

  // ===== WebSocket =====

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    ws._subscribedBotId = url.searchParams.get('botId') || undefined;
    ws.send(JSON.stringify({ type: 'state', data: manager.getGlobalState(ws._subscribedBotId) }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribe') {
          ws._subscribedBotId = msg.botId || undefined;
          ws.send(JSON.stringify({ type: 'state', data: manager.getGlobalState(ws._subscribedBotId) }));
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
    console.log(`\n⚡ VortexPvE Minecraft Client v2.1 запущен!`);
    console.log(`   ➜ Клиент:          http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    console.log(`   ➜ OBS HUD Overlay: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/overlay.html?obs=1\n`);
  });

  const graceful = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', graceful);
  process.on('SIGTERM', graceful);
}

module.exports = { createAppServer };
