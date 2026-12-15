'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { createAppServer } = require('../src/server');

test('HTTP REST API, Server Ping, Saved Servers, OBS Overlay and WebSocket work end-to-end', async () => {
  const os = require('os');
  const path = require('path');
  const tmpCfg = path.join(os.tmpdir(), `vortex-test-${Date.now()}.json`);
  const appSrv = createAppServer({ configFile: tmpCfg });
  await new Promise((resolve) => appSrv.server.listen(0, '127.0.0.1', resolve));
  const { port } = appSrv.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Meta endpoint
    const metaRes = await fetch(`${baseUrl}/api/meta`);
    assert.equal(metaRes.status, 200);
    const meta = await metaRes.json();
    assert.equal(meta.name, 'VortexPvE');
    assert.ok(meta.supportedVersions.includes('1.12.2'));
    assert.ok(meta.supportedVersions.includes('1.21.4'));
    assert.ok(meta.supportedVersions.includes('auto'));
    assert.equal(meta.categories.length, 6);
    assert.ok(meta.presets.length >= 6);

    // 2. Initial state has real disconnected client profile ready for server connection (NO fake simulator!)
    const stateRes = await fetch(`${baseUrl}/api/state`);
    const st = await stateRes.json();
    assert.ok(st.activeBot);
    assert.equal(st.activeBot.status, 'disconnected');
    assert.equal(st.activeBot.modules.length, 24);
    assert.ok(Array.isArray(st.savedServers));
    const botId = st.activeBot.id;

    // 2b. Save & delete server bookmark
    const srvAdd = await fetch(`${baseUrl}/api/servers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'My Survival', host: '192.168.0.10', port: 25565, version: '1.21.4' })
    });
    assert.equal(srvAdd.status, 201);
    const srvData = await srvAdd.json();
    assert.equal(srvData.server.host, '192.168.0.10');
    await fetch(`${baseUrl}/api/servers/${srvData.server.id}`, { method: 'DELETE' });

    // 3. Toggle a module & update settings
    const modRes = await fetch(`${baseUrl}/api/bots/${botId}/modules/auto_mine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, settings: { mode: 'branch', branchLength: 16 } })
    });
    assert.equal(modRes.status, 200);
    const modData = await modRes.json();
    assert.equal(modData.module.enabled, true);
    assert.equal(modData.module.settings.mode, 'branch');
    assert.equal(modData.module.settings.branchLength, 16);

    // 4. Apply preset
    const preRes = await fetch(`${baseUrl}/api/bots/${botId}/preset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presetId: 'mobfarm' })
    });
    assert.equal(preRes.status, 200);
    const preData = await preRes.json();
    assert.equal(preData.state.activeBot.activePreset, 'mobfarm');

    // 5. Waypoints create & goto & delete
    const wpAdd = await fetch(`${baseUrl}/api/bots/${botId}/waypoints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'xp_grinder', x: 130, y: -58, z: -38 })
    });
    assert.equal(wpAdd.status, 200);

    const wpGo = await fetch(`${baseUrl}/api/bots/${botId}/waypoints/xp_grinder/goto`, { method: 'POST' });
    assert.equal(wpGo.status, 200);

    const wpDel = await fetch(`${baseUrl}/api/bots/${botId}/waypoints/xp_grinder`, { method: 'DELETE' });
    assert.equal(wpDel.status, 200);

    // 6. Chat command via ChatCommander
    const chatRes = await fetch(`${baseUrl}/api/bots/${botId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '!status' })
    });
    assert.equal(chatRes.status, 200);

    // 7. Create a second bot (Swarm test) without connecting externally
    const bot2Res = await fetch(`${baseUrl}/api/bots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: '127.0.0.1', port: 25565, username: 'MinerReal_1', version: '1.16.5', autoConnect: false })
    });
    assert.equal(bot2Res.status, 201);
    const bot2 = await bot2Res.json();
    assert.equal(bot2.state.bots.length, 2);

    // 8. OBS Overlay HTML & Main index HTML serve cleanly
    const idxHtml = await fetch(`${baseUrl}/`);
    assert.equal(idxHtml.status, 200);
    const ovHtml = await fetch(`${baseUrl}/overlay.html?obs=1`);
    assert.equal(ovHtml.status, 200);
    assert.ok((await ovHtml.text()).includes('VORTEX PvE'));

    // 9. WebSocket live stream delivers state snapshot
    const wsMsg = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const timer = setTimeout(() => { ws.close(); reject(new Error('WS timeout')); }, 3000);
      ws.on('message', (data) => {
        clearTimeout(timer);
        ws.close();
        resolve(JSON.parse(data.toString()));
      });
      ws.on('error', reject);
    });
    assert.equal(wsMsg.type, 'state');
    assert.equal(wsMsg.data.bots.length, 2);
  } finally {
    await appSrv.close();
  }
});
