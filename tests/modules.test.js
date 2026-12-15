'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ActionCoordinator } = require('../src/core/ActionCoordinator');
const { createAllModules, MODULE_CATEGORIES } = require('../src/modules');
const { BUILTIN_PRESETS } = require('../src/core/Presets');
const { BotSession } = require('../src/core/BotSession');

test('ActionCoordinator enforces strict priority preemption and release', () => {
  const coord = new ActionCoordinator();
  assert.equal(coord.acquire('auto_mine', 40, 'Mining'), true);
  assert.equal(coord.getState().owner, 'auto_mine');

  // Lower priority cannot steal lock
  assert.equal(coord.acquire('anti_afk', 10, 'AFK'), false);
  assert.equal(coord.getState().owner, 'auto_mine');

  // Higher priority (survival) preempts mining
  assert.equal(coord.acquire('auto_eat', 95, 'Eating'), true);
  assert.equal(coord.getState().owner, 'auto_eat');

  // Wrong owner cannot release
  coord.release('auto_mine');
  assert.equal(coord.getState().owner, 'auto_eat');

  // Correct owner releases cleanly
  coord.release('auto_eat');
  assert.equal(coord.getState().owner, null);
});

test('Module registry contains all 24 unique PvE modules across 6 categories', () => {
  const mods = createAllModules();
  assert.equal(mods.size, 24);
  assert.equal(MODULE_CATEGORIES.length, 6);

  const validCats = new Set(MODULE_CATEGORIES.map((c) => c.id));
  for (const mod of mods.values()) {
    assert.ok(validCats.has(mod.category), `Invalid category for ${mod.id}`);
    const s = mod.serialize();
    assert.ok(s.id && s.name && Array.isArray(s.schema));
  }
});

test('Presets reference only existing modules and apply cleanly on BotSession', () => {
  const session = new BotSession('test_mc', { host: 'localhost', port: 25565, username: 'TestFarmer' });
  try {
    for (const preset of BUILTIN_PRESETS) {
      for (const modId of preset.enabledModules) {
        assert.ok(session.modules.has(modId), `Preset ${preset.id} references missing module ${modId}`);
      }
      assert.equal(session.applyPreset(preset.id), true);
      assert.equal(session.activePreset, preset.id);
    }

    // Profile round-trip export & import
    const exported = session.exportProfile();
    assert.equal(exported.schemaVersion, 2);
    assert.equal(session.importProfile(exported), true);
  } finally {
    session.disconnect('test done');
  }
});

test('PveKillAuraModule attacks hostile mobs and NEVER attacks players', async () => {
  const { Vec3 } = require('vec3');
  const { createVersionCompat } = require('../src/core/versionCompat');
  const { PveKillAuraModule } = require('../src/modules/combat/PveKillAuraModule');

  const attacked = [];
  const sword = { slot: 36, name: 'netherite_sword', enchants: [{ name: 'sharpness', lvl: 5 }] };
  const playerEnt = { id: 1, type: 'player', username: 'Friend', position: new Vec3(1, 64, 0), height: 1.8 };
  const zombieEnt = { id: 2, type: 'hostile', name: 'zombie', position: new Vec3(3, 64, 0), height: 1.8 };

  const fakeSession = {
    compat: createVersionCompat('1.21.4'),
    coordinator: new ActionCoordinator(),
    recordMetric() {},
    stopPathfinding() {},
    log() {},
    bot: {
      entity: { id: 0, position: new Vec3(0, 64, 0), onGround: true, yaw: 0 },
      heldItem: null,
      entities: { 1: playerEnt, 2: zombieEnt },
      inventory: { items: () => [sword], slots: {} },
      async equip(item) { this.heldItem = item; },
      async lookAt() {},
      setControlState() {},
      attack(ent) { attacked.push(ent.id); }
    }
  };

  const mod = new PveKillAuraModule();
  mod.setEnabled(true, fakeSession);
  await mod.onTick(fakeSession);

  assert.deepEqual(attacked, [2]);
  assert.equal(fakeSession.bot.heldItem.name, 'netherite_sword');
});
