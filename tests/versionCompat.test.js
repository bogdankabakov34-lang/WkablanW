'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseMcVersion,
  createVersionCompat,
  classifyEntity
} = require('../src/core/versionCompat');

test('parseMcVersion handles 1.12.2 through 1.21.11 and 26.1+', () => {
  const v112 = parseMcVersion('1.12.2');
  assert.equal(v112.is112, true);
  assert.equal(v112.is113Plus, false);
  assert.equal(v112.is118Plus, false);

  const v116 = parseMcVersion('1.16.5');
  assert.equal(v116.is113Plus, true);
  assert.equal(v116.is116Plus, true);
  assert.equal(v116.is118Plus, false);

  const v1205 = parseMcVersion('1.20.6');
  assert.equal(v1205.is1205Plus, true);
  assert.equal(v1205.is121Plus, false);

  const v121 = parseMcVersion('1.21.4');
  assert.equal(v121.is121Plus, true);

  const v26 = parseMcVersion('26.1');
  assert.equal(v26.isModernScheme, true);
  assert.equal(v26.is113Plus, true);
  assert.equal(v26.is121Plus, true);
});

test('versionCompat adapts crops, bonemeal, diamond Y-level between 1.12.2 and 1.21.4', () => {
  const c112 = createVersionCompat('1.12.2');
  const c121 = createVersionCompat('1.21.4');

  assert.equal(c112.getOptimalDiamondY(), 11);
  assert.equal(c121.getOptimalDiamondY(), -58);

  assert.equal(c112.getSugarCaneBlockName(), 'reeds');
  assert.equal(c121.getSugarCaneBlockName(), 'sugar_cane');

  assert.equal(c112.isBoneMeal({ name: 'dye', metadata: 15 }), true);
  assert.equal(c112.isBoneMeal({ name: 'dye', metadata: 4 }), false);
  assert.equal(c121.isBoneMeal({ name: 'bone_meal', metadata: 0 }), true);

  // 1.12.2 wheat/carrot maturity & food scoring aliases
  const matureWheat112 = c112.getCropInfo({ name: 'wheat', metadata: 7 });
  assert.equal(matureWheat112.mature, true);
  assert.equal(matureWheat112.seed, 'wheat_seeds');

  const matureCarrot112 = c112.getCropInfo({ name: 'carrots', metadata: 7 });
  assert.equal(matureCarrot112.mature, true);
  assert.equal(matureCarrot112.seed, 'carrot');
  assert.ok(c112.scoreFood({ name: 'carrot' }) > 0);
  assert.equal(c112.scoreFood({ name: 'rotten_flesh' }), 0);

  // 1.21.4 wheat maturity via getProperties()
  const youngWheat121 = c121.getCropInfo({ name: 'wheat', getProperties: () => ({ age: 3 }) });
  assert.equal(youngWheat121.mature, false);

  const matureWheat121 = c121.getCropInfo({ name: 'wheat', getProperties: () => ({ age: 7 }) });
  assert.equal(matureWheat121.mature, true);
});

test('versionCompat scores weapons, enchantments (1.12 & 1.20.5+), armor and entities', () => {
  const compat = createVersionCompat('1.21.4');

  const smiteSword = {
    name: 'netherite_sword',
    enchants: [{ name: 'smite', lvl: 5 }, { name: 'looting', lvl: 3 }]
  };
  const plainSword = { name: 'diamond_sword', enchants: [] };

  const smiteVsZombie = compat.scoreWeapon(smiteSword, 'zombie', true);
  const smiteVsCreeper = compat.scoreWeapon(smiteSword, 'creeper', true);
  const plainVsZombie = compat.scoreWeapon(plainSword, 'zombie', true);

  assert.ok(smiteVsZombie > smiteVsCreeper);
  assert.ok(smiteVsZombie > plainVsZombie);

  const nethChest = { name: 'netherite_chestplate', enchants: [{ name: 'protection', lvl: 4 }] };
  const ironChest = { name: 'iron_chestplate', enchants: [] };
  assert.ok(compat.scoreArmor(nethChest, 'torso') > compat.scoreArmor(ironChest, 'torso'));
  assert.equal(compat.scoreArmor(nethChest, 'head'), 0);

  assert.equal(classifyEntity({ type: 'player', username: 'Alex' }), 'player');
  assert.equal(classifyEntity({ name: 'warden' }), 'boss');
  assert.equal(classifyEntity({ name: 'creeper' }), 'hostile');
  assert.equal(classifyEntity({ name: 'cow' }), 'passive');
  assert.equal(classifyEntity({ name: 'experience_orb' }), 'xp');
});
