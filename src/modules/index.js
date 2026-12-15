'use strict';

const { PveKillAuraModule } = require('./combat/PveKillAuraModule');
const { MobGrinderModule } = require('./combat/MobGrinderModule');
const { AutoBowModule } = require('./combat/AutoBowModule');
const { AutoShieldModule } = require('./combat/AutoShieldModule');

const { AutoEatModule } = require('./survival/AutoEatModule');
const { AutoTotemModule } = require('./survival/AutoTotemModule');
const { AutoArmorModule } = require('./survival/AutoArmorModule');
const { AutoFleeModule } = require('./survival/AutoFleeModule');

const { AutoMineModule } = require('./mining/AutoMineModule');
const { OreVeinMinerModule } = require('./mining/OreVeinMinerModule');
const { AutoToolModule } = require('./mining/AutoToolModule');
const { AutoTorchModule } = require('./mining/AutoTorchModule');

const { CropFarmerModule } = require('./farming/CropFarmerModule');
const { TreeChopperModule } = require('./farming/TreeChopperModule');
const { AutoFisherModule } = require('./farming/AutoFisherModule');
const { AnimalBreederModule } = require('./farming/AnimalBreederModule');

const { AutoLootModule } = require('./logistics/AutoLootModule');
const { AutoDepositModule } = require('./logistics/AutoDepositModule');
const { AutoTrashModule } = require('./logistics/AutoTrashModule');
const { AutoCraftSmeltModule } = require('./logistics/AutoCraftSmeltModule');

const { WaypointRunnerModule } = require('./utility/WaypointRunnerModule');
const { XpMendingModule } = require('./utility/XpMendingModule');
const { AntiAfkModule } = require('./utility/AntiAfkModule');
const { ChatCommanderModule } = require('./utility/ChatCommanderModule');

const MODULE_CATEGORIES = [
  { id: 'combat', name: 'PvE Бой', icon: '⚔', color: '#ff4d6d' },
  { id: 'survival', name: 'Выживание', icon: '🛡', color: '#10b981' },
  { id: 'mining', name: 'Авто-шахта', icon: '⛏', color: '#38bdf8' },
  { id: 'farming', name: 'Фермы и Лес', icon: '🌾', color: '#facc15' },
  { id: 'logistics', name: 'Склад и Крафт', icon: '📦', color: '#a855f7' },
  { id: 'utility', name: 'Утилиты и Видео', icon: '🎬', color: '#f97316' }
];

function createAllModules() {
  const list = [
    // Combat (4)
    new PveKillAuraModule(),
    new MobGrinderModule(),
    new AutoBowModule(),
    new AutoShieldModule(),
    // Survival (4)
    new AutoEatModule(),
    new AutoTotemModule(),
    new AutoArmorModule(),
    new AutoFleeModule(),
    // Mining (4)
    new AutoMineModule(),
    new OreVeinMinerModule(),
    new AutoToolModule(),
    new AutoTorchModule(),
    // Farming (4)
    new CropFarmerModule(),
    new TreeChopperModule(),
    new AutoFisherModule(),
    new AnimalBreederModule(),
    // Logistics (4)
    new AutoLootModule(),
    new AutoDepositModule(),
    new AutoTrashModule(),
    new AutoCraftSmeltModule(),
    // Utility (4)
    new WaypointRunnerModule(),
    new XpMendingModule(),
    new AntiAfkModule(),
    new ChatCommanderModule()
  ];

  const map = new Map();
  for (const mod of list) {
    map.set(mod.id, mod);
  }
  return map;
}

module.exports = { createAllModules, MODULE_CATEGORIES };
