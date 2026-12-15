'use strict';

/**
 * Готовые профили (пресеты) для мгновенного запуска популярных сценариев фарма.
 */
const BUILTIN_PRESETS = [
  {
    id: 'mobfarm',
    name: 'Моб-ферма Pro',
    icon: '⚔',
    color: '#ff4d6d',
    description: 'Максимальный фарм опыта и лута с мобов: PvE KillAura с Добычей, сбор XP, авто-починка, тотем, еда и разгрузка сундуков.',
    enabledModules: [
      'pve_killaura', 'mob_grinder', 'auto_shield',
      'auto_eat', 'auto_totem', 'auto_armor', 'auto_flee',
      'auto_loot', 'auto_deposit', 'auto_trash',
      'xp_mending', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      pve_killaura: { preferLooting: true, criticals: true, kiteCreepers: true, range: 4.6 },
      auto_loot: { collectItems: true, collectXp: true, radius: 14 },
      auto_deposit: { fillThresholdPct: 80 }
    }
  },
  {
    id: 'diamond_mine',
    name: 'Алмазная шахта',
    icon: '💎',
    color: '#38bdf8',
    description: 'Турбо-шахта на лучшей высоте версии (Y=-58 / Y=11): Strip-туннели + VeinMiner по алмазам/обломкам, факелы, выброс булыжника, упаковка в блоки.',
    enabledModules: [
      'auto_mine', 'ore_vein_miner', 'auto_tool', 'auto_torch',
      'pve_killaura', 'auto_eat', 'auto_totem', 'auto_armor', 'auto_flee',
      'auto_loot', 'auto_trash', 'auto_craft_smelt', 'auto_deposit',
      'xp_mending', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      auto_mine: { mode: 'strip', targetY: 0, avoidLiquids: true },
      ore_vein_miner: { preferFortune: true, scanRadius: 24 },
      auto_tool: { enchantPreference: 'fortune', minDurabilityGuard: 15 },
      pve_killaura: { autoChase: false, range: 4.2 }
    }
  },
  {
    id: 'mega_farmer',
    name: 'Мега-фермер',
    icon: '🌾',
    color: '#facc15',
    description: 'Полная автоматизация грядок и загонов: сбор/посев культур, ускорение костной мукой, разведение и стрижка животных, сжатие в снопы и склад.',
    enabledModules: [
      'crop_farmer', 'animal_breeder',
      'auto_eat', 'auto_armor', 'auto_flee',
      'auto_loot', 'auto_deposit', 'auto_craft_smelt',
      'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      crop_farmer: { radius: 24, replant: true, useBoneMeal: true },
      animal_breeder: { breedAnimals: true, shearSheep: true, radius: 18 }
    }
  },
  {
    id: 'lumberjack',
    name: 'Лесоруб 3000',
    icon: '🪓',
    color: '#22c55e',
    description: 'Вырубка леса любых пород (1.12–1.21.4) с моментальной посадкой саженцев и вывозом древесины на склад.',
    enabledModules: [
      'tree_chopper', 'auto_tool',
      'pve_killaura', 'auto_eat', 'auto_armor', 'auto_flee',
      'auto_loot', 'auto_deposit',
      'xp_mending', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      tree_chopper: { radius: 28, replantSaplings: true },
      pve_killaura: { autoChase: false, range: 4.0 }
    }
  },
  {
    id: 'fisher',
    name: 'Рыбак-миллионер',
    icon: '🎣',
    color: '#06b6d4',
    description: 'AFK-рыбалка за зачарованными книгами и сокровищами с выбором лучшей удочки, защитой от мобов ночью и разгрузкой улова.',
    enabledModules: [
      'auto_fisher',
      'pve_killaura', 'auto_eat', 'auto_totem', 'auto_armor', 'auto_flee',
      'auto_deposit', 'xp_mending', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      auto_fisher: { preferEnchantedRod: true, minRodDurability: 5 },
      pve_killaura: { autoChase: false, range: 4.2 }
    }
  },
  {
    id: 'all_in_one',
    name: 'Полный комбайн',
    icon: '🚀',
    color: '#a855f7',
    description: 'Универсальный PvE-выживатель: сам дерётся, фармит руды и урожай рядом, лутает, крафтит блоки, чинит снаряжение и бережёт жизнь!',
    enabledModules: [
      'pve_killaura', 'auto_bow', 'auto_shield',
      'auto_eat', 'auto_totem', 'auto_armor', 'auto_flee',
      'ore_vein_miner', 'auto_tool', 'auto_torch',
      'crop_farmer', 'auto_loot', 'auto_deposit', 'auto_trash', 'auto_craft_smelt',
      'xp_mending', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {
      pve_killaura: { preferLooting: true, criticals: true, autoChase: true },
      ore_vein_miner: { scanRadius: 18 },
      crop_farmer: { radius: 16, replant: true }
    }
  },
  {
    id: 'safe_idle',
    name: 'Безопасный пауза-режим',
    icon: '⏸',
    color: '#94a3b8',
    description: 'Останавливает весь фарм, оставляя только базовую защиту (еда, броня, тотем, анти-AFK и команды в чате).',
    enabledModules: [
      'auto_eat', 'auto_totem', 'auto_armor', 'auto_flee', 'anti_afk', 'chat_commander'
    ],
    settingsOverrides: {}
  }
];

function getPresetById(id) {
  return BUILTIN_PRESETS.find((p) => p.id === id) || null;
}

module.exports = { BUILTIN_PRESETS, getPresetById };
