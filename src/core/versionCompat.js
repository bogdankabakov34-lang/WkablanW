'use strict';

const mcDataLoader = require('minecraft-data');

/**
 * Список популярных поддерживаемых версий Minecraft (1.12+ до новейших 1.21.x / 26.x).
 */
const SUPPORTED_VERSIONS = [
  'auto',
  '26.1',
  '1.21.11', '1.21.9', '1.21.8', '1.21.6', '1.21.5', '1.21.4', '1.21.3', '1.21.1',
  '1.20.6', '1.20.4', '1.20.2', '1.20.1',
  '1.19.4', '1.19.3', '1.19.2', '1.19',
  '1.18.2',
  '1.17.1',
  '1.16.5',
  '1.15.2',
  '1.14.4',
  '1.13.2',
  '1.12.2'
];

/**
 * Парсит строку версии Minecraft (поддерживает как 1.12.2–1.21.11, так и новую нумерацию 26.1+).
 */
function parseMcVersion(versionStr) {
  if (!versionStr || versionStr === 'auto') {
    return {
      raw: 'auto',
      major: 1,
      minor: 21,
      patch: 4,
      isModernScheme: false,
      is112: false,
      is113Plus: true,
      is114Plus: true,
      is116Plus: true,
      is117Plus: true,
      is118Plus: true,
      is119Plus: true,
      is120Plus: true,
      is1205Plus: true,
      is121Plus: true
    };
  }

  const clean = String(versionStr).trim().split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] || 1;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;

  // Новая схема Mojang (26.1+): всегда новее 1.21.x
  const isModernScheme = major >= 26;

  const atLeast = (minMinor, minPatch = 0) => {
    if (isModernScheme) return true;
    if (major > 1) return true;
    if (minor !== minMinor) return minor > minMinor;
    return patch >= minPatch;
  };

  return {
    raw: clean,
    major,
    minor,
    patch,
    isModernScheme,
    is112: !isModernScheme && major === 1 && minor === 12,
    is113Plus: atLeast(13),
    is114Plus: atLeast(14),
    is116Plus: atLeast(16),
    is117Plus: atLeast(17),
    is118Plus: atLeast(18),
    is119Plus: atLeast(19),
    is120Plus: atLeast(20),
    is1205Plus: atLeast(20, 5),
    is121Plus: atLeast(21)
  };
}

/**
 * Создаёт адаптер совместимости для конкретной версии Minecraft (1.12.2 – 26.1).
 */
function createVersionCompat(versionStr) {
  const ver = parseMcVersion(versionStr);
  let mcData = null;
  try {
    mcData = mcDataLoader(ver.raw === 'auto' ? '1.21.4' : ver.raw);
  } catch {
    mcData = mcDataLoader('1.21.4');
  }

  return {
    version: ver,
    mcData,

    /**
     * Оптимальная высота Y для добычи алмазов в зависимости от версии.
     */
    getOptimalDiamondY() {
      return ver.is118Plus ? -58 : 11;
    },

    /**
     * Оптимальная высота Y для древних обломков (Nether).
     */
    getOptimalDebrisY() {
      return 15;
    },

    /**
     * Имя блока тростника (1.12: reeds, 1.13+: sugar_cane).
     */
    getSugarCaneBlockName() {
      return ver.is113Plus ? 'sugar_cane' : 'reeds';
    },

    /**
     * Проверяет, является ли предмет костной мукой (в 1.12.2 это dye с metadata === 15).
     */
    isBoneMeal(item) {
      if (!item) return false;
      if (item.name === 'bone_meal') return true;
      if (ver.is112 && item.name === 'dye' && item.metadata === 15) return true;
      return false;
    },

    /**
     * Возвращает имя тотема бессмертия.
     */
    isTotem(item) {
      return !!item && (item.name === 'totem_of_undying' || item.name === 'totem');
    },

    /**
     * Проверяет зрелость сельскохозяйственной культуры на любой версии 1.12–26.x.
     */
    getCropInfo(block) {
      if (!block || !block.name) return null;
      const name = block.name;

      // Читаем age универсально: сначала state properties (1.13+), потом metadata (1.12.2)
      let age = null;
      if (typeof block.getProperties === 'function') {
        const props = block.getProperties();
        if (props && props.age !== undefined) {
          age = Number(props.age);
        }
      }
      if (age === null && typeof block.metadata === 'number') {
        age = block.metadata;
      }

      if (name === 'wheat') {
        return { crop: 'wheat', mature: age >= 7, seed: 'wheat_seeds', replant: true };
      }
      if (name === 'carrots') {
        return { crop: 'carrots', mature: age >= 7, seed: 'carrot', replant: true };
      }
      if (name === 'potatoes') {
        return { crop: 'potatoes', mature: age >= 7, seed: 'potato', replant: true };
      }
      if (name === 'beetroots') {
        return { crop: 'beetroots', mature: age >= 3, seed: 'beetroot_seeds', replant: true };
      }
      if (name === 'nether_wart') {
        return { crop: 'nether_wart', mature: age >= 3, seed: 'nether_wart', replant: true };
      }
      if (name === 'sweet_berry_bush') {
        return { crop: 'sweet_berry_bush', mature: age >= 3, seed: 'sweet_berries', replant: false, rightClickHarvest: true };
      }
      if (name === 'cocoa') {
        // В 1.12.2 возраст какао лежит в верхних 2 битах metadata (metadata >> 2)
        const cocoaAge = ver.is113Plus ? age : ((block.metadata || 0) >> 2);
        return { crop: 'cocoa', mature: cocoaAge >= 2, seed: ver.is113Plus ? 'cocoa_beans' : 'dye', replant: false };
      }
      if (name === 'sugar_cane' || name === 'reeds') {
        return { crop: 'sugar_cane', mature: true, seed: null, replant: false, leaveBottom: true };
      }
      if (name === 'bamboo') {
        return { crop: 'bamboo', mature: true, seed: null, replant: false, leaveBottom: true };
      }
      if (name === 'melon' || name === 'melon_block' || name === 'pumpkin' || name === 'carved_pumpkin') {
        return { crop: name, mature: true, seed: null, replant: false };
      }
      return null;
    },

    /**
     * Список всех блоков брёвен (деревьев) для 1.12–26.x.
     */
    isLogBlock(blockName) {
      if (!blockName) return false;
      if (blockName === 'log' || blockName === 'log2') return true;
      return (
        blockName.endsWith('_log') ||
        blockName.endsWith('_stem') ||
        blockName === 'bamboo_block'
      );
    },

    /**
     * Сопоставление бревна с подходящим саженцем.
     */
    getSaplingForLog(logName) {
      if (!logName) return 'oak_sapling';
      if (logName === 'log' || logName === 'log2') return 'sapling';
      const prefix = logName.replace(/_(log|stem)$/, '');
      if (prefix === 'crimson') return 'crimson_fungus';
      if (prefix === 'warped') return 'warped_fungus';
      if (prefix === 'mangrove') return 'mangrove_propagule';
      return `${prefix}_sapling`;
    },

    /**
     * Является ли блок рудой (обычной, сланцевой или Незера).
     */
    isOreBlock(blockName) {
      if (!blockName) return false;
      return (
        blockName.endsWith('_ore') ||
        blockName === 'ancient_debris' ||
        blockName === 'quartz_ore'
      );
    },

    /**
     * Является ли блок контейнером для хранения (сундук, бочка, шалкер).
     */
    isStorageContainer(blockName) {
      if (!blockName) return false;
      return (
        blockName === 'chest' ||
        blockName === 'trapped_chest' ||
        blockName === 'barrel' ||
        blockName.endsWith('shulker_box')
      );
    },

    /**
     * Является ли блок печью (обычной, плавильней или коптильней).
     */
    isFurnaceBlock(blockName) {
      if (!blockName) return false;
      return (
        blockName === 'furnace' ||
        blockName === 'lit_furnace' ||
        blockName === 'blast_furnace' ||
        blockName === 'smoker'
      );
    },

    /**
     * Извлекает карту зачарований предмета с поддержкой:
     * - 1.12.2 (nbt.ench)
     * - 1.13–1.20.4 (nbt.Enchantments)
     * - 1.20.5–26.x (Data Components / item.enchants)
     */
    getEnchantments(item) {
      const result = {};
      if (!item) return result;

      // Современный API prismarine-item (1.20.5+ и часто работает на всех версиях)
      if (Array.isArray(item.enchants)) {
        for (const e of item.enchants) {
          if (e && e.name) {
            const key = String(e.name).replace(/^minecraft:/, '');
            result[key] = Math.max(result[key] || 0, Number(e.lvl || e.level || 1));
          }
        }
      }

      // NBT-формат (1.12–1.20.4)
      const nbtVal = item.nbt?.value;
      const list =
        nbtVal?.Enchantments?.value?.value ||
        nbtVal?.ench?.value?.value ||
        [];

      if (Array.isArray(list)) {
        for (const entry of list) {
          const rawId = entry?.id?.value;
          const lvl = Number(entry?.lvl?.value || 1);
          if (typeof rawId === 'string') {
            const key = rawId.replace(/^minecraft:/, '');
            result[key] = Math.max(result[key] || 0, lvl);
          } else if (typeof rawId === 'number' && mcData?.enchantments?.[rawId]) {
            const key = mcData.enchantments[rawId].name;
            result[key] = Math.max(result[key] || 0, lvl);
          }
        }
      }

      // Data components (1.20.5+ fallback)
      if (Array.isArray(item.components)) {
        for (const comp of item.components) {
          if (comp?.type === 'enchantments' && comp?.data?.enchantments) {
            for (const e of comp.data.enchantments) {
              const enchInfo = mcData?.enchantments?.[e.id];
              const key = enchInfo?.name || String(e.id);
              result[key] = Math.max(result[key] || 0, Number(e.level || 1));
            }
          }
        }
      }

      return result;
    },

    /**
     * Вычисляет оставшуюся прочность предмета (null если предмет не изнашивается).
     */
    getRemainingDurability(item) {
      if (!item || !item.maxDurability) return null;
      const used = Number(item.durabilityUsed || 0);
      return Math.max(0, item.maxDurability - used);
    },

    /**
     * Кулдаун атаки оружия в миллисекундах (боевая система 1.9+/1.12+).
     */
    getWeaponCooldownMs(item) {
      if (!item || !item.name) return 260;
      const n = item.name;
      if (n.endsWith('_sword')) return 625;
      if (n === 'trident') return 910;
      if (n === 'mace') return 1670;
      if (n.endsWith('_axe')) {
        if (n.startsWith('wooden_') || n.startsWith('stone_')) return 1250;
        if (n.startsWith('iron_')) return 1115;
        return 1000; // golden, diamond, netherite
      }
      if (n.endsWith('_pickaxe')) return 835;
      if (n.endsWith('_shovel')) return 1000;
      if (n.endsWith('_hoe')) return 350;
      return 260;
    },

    /**
     * Оценка боевой мощи оружия против конкретного типа моба.
     */
    scoreWeapon(item, targetName = '', preferLooting = true) {
      if (!item || !item.name) return 0;
      const n = item.name;

      let base = 1;
      if (n.endsWith('_sword')) {
        if (n.startsWith('netherite_')) base = 8;
        else if (n.startsWith('diamond_')) base = 7;
        else if (n.startsWith('iron_')) base = 6;
        else if (n.startsWith('stone_')) base = 5;
        else if (n.startsWith('golden_') || n.startsWith('wooden_')) base = 4;
      } else if (n.endsWith('_axe')) {
        if (n.startsWith('netherite_')) base = 9.2;
        else if (n.startsWith('diamond_')) base = 8.4;
        else if (n.startsWith('iron_')) base = 8.0;
        else if (n.startsWith('stone_')) base = 7.5;
        else base = 6.0;
        // Меч имеет лучший DPS и разящий клинок в PvE — лёгкий штраф топору
        base *= 0.88;
      } else if (n === 'trident') {
        base = 8.5;
      } else if (n === 'mace') {
        base = 7.5;
      } else {
        return 0;
      }

      const ench = this.getEnchantments(item);
      if (ench.sharpness) base += 0.5 * ench.sharpness + 0.5;
      if (ench.smite && UNDEAD_MOBS.has(targetName)) base += 2.5 * ench.smite;
      if (ench.bane_of_arthropods && ARTHROPOD_MOBS.has(targetName)) base += 2.5 * ench.bane_of_arthropods;
      if (ench.fire_aspect) base += 1.2 * ench.fire_aspect;
      if (ench.sweeping || ench.sweeping_edge) base += 1.0 * (ench.sweeping || ench.sweeping_edge);
      if (preferLooting && ench.looting) base += 2.0 * ench.looting;

      // Штраф за почти сломанное оружие
      const dur = this.getRemainingDurability(item);
      if (dur !== null && dur <= 10) base *= 0.1;

      return base;
    },

    /**
     * Оценка элемента брони для конкретного слота ('head', 'torso', 'legs', 'feet').
     */
    scoreArmor(item, slotName) {
      if (!item || !item.name) return 0;
      const n = item.name;
      const slotMatchers = {
        head: (s) => s.endsWith('_helmet') || s === 'turtle_helmet',
        torso: (s) => s.endsWith('_chestplate'),
        legs: (s) => s.endsWith('_leggings'),
        feet: (s) => s.endsWith('_boots')
      };
      if (!slotMatchers[slotName] || !slotMatchers[slotName](n)) return 0;

      let base = 2;
      if (n.startsWith('netherite_')) base = 14;
      else if (n.startsWith('diamond_')) base = 12;
      else if (n.startsWith('iron_')) base = 8;
      else if (n.startsWith('chainmail_')) base = 6;
      else if (n.startsWith('turtle_')) base = 7;
      else if (n.startsWith('golden_')) base = 5;
      else if (n.startsWith('leather_')) base = 3;

      const ench = this.getEnchantments(item);
      if (ench.protection) base += ench.protection * 1.8;
      if (ench.fire_protection) base += ench.fire_protection * 0.7;
      if (ench.blast_protection) base += ench.blast_protection * 0.7;
      if (ench.projectile_protection) base += ench.projectile_protection * 0.7;
      if (ench.unbreaking) base += ench.unbreaking * 0.4;
      if (ench.mending) base += 2.0;
      if (ench.thorns) base += ench.thorns * 0.5;
      if (ench.feather_falling) base += ench.feather_falling * 0.6;
      if (ench.depth_strider) base += ench.depth_strider * 0.4;

      return base;
    },

    /**
     * Оценка еды (исключает ядовитую и нежелательную пищу).
     */
    scoreFood(item) {
      if (!item || !item.name) return 0;
      if (BAD_FOODS.has(item.name)) return 0;
      const foodAliases112 = { carrot: 'carrots', potato: 'potatoes', melon: 'melon_block' };
      const food = mcData?.foodsByName?.[item.name] || mcData?.foodsByName?.[foodAliases112[item.name]];
      if (!food) return 0;
      // Золотые яблоки храним отдельно для экстренного лечения
      if (item.name === 'golden_apple' || item.name === 'enchanted_golden_apple') return 1;
      return (food.foodPoints || 0) * 1.5 + (food.saturation || 0);
    },

    /**
     * Проверяет, является ли сущность поплавком удочки (1.12–26.x).
     */
    isFishingBobber(entity) {
      if (!entity) return false;
      const n = String(entity.name || entity.displayName || '').toLowerCase();
      return (
        n === 'fishing_bobber' ||
        n === 'fishing_hook' ||
        n === 'fishing_float' ||
        n.includes('fishing')
      );
    },

    /**
     * Безопасный номер слота экипировки с fallback.
     */
    getEquipmentSlot(bot, destination) {
      if (bot && typeof bot.getEquipmentDestSlot === 'function') {
        try {
          const s = bot.getEquipmentDestSlot(destination);
          if (typeof s === 'number') return s;
        } catch {
          // fallback below
        }
      }
      const fallback = { head: 5, torso: 6, legs: 7, feet: 8, 'off-hand': 45 };
      return fallback[destination] ?? 45;
    }
  };
}

const BAD_FOODS = new Set([
  'rotten_flesh',
  'spider_eye',
  'poisonous_potato',
  'pufferfish',
  'chorus_fruit',
  'suspicious_stew',
  'chicken',
  'raw_chicken'
]);

const UNDEAD_MOBS = new Set([
  'zombie', 'zombie_villager', 'husk', 'drowned', 'zombified_piglin', 'zombie_pigman',
  'skeleton', 'stray', 'wither_skeleton', 'bogged', 'phantom', 'wither', 'zoglin'
]);

const ARTHROPOD_MOBS = new Set([
  'spider', 'cave_spider', 'silverfish', 'endermite', 'bee'
]);

const HOSTILE_MOBS = new Set([
  'zombie', 'zombie_villager', 'husk', 'drowned', 'skeleton', 'stray', 'bogged',
  'wither_skeleton', 'creeper', 'spider', 'cave_spider', 'witch', 'slime', 'magma_cube',
  'blaze', 'ghast', 'phantom', 'silverfish', 'endermite', 'guardian', 'elder_guardian',
  'shulker', 'vindicator', 'evoker', 'pillager', 'ravager', 'vex', 'hoglin', 'zoglin',
  'piglin_brute', 'warden', 'breeze', 'creaking', 'wither', 'ender_dragon', 'enderman',
  'zombified_piglin', 'zombie_pigman', 'piglin'
]);

const BOSS_MOBS = new Set(['wither', 'ender_dragon', 'warden', 'elder_guardian']);

const RANGED_THREATS = new Set([
  'skeleton', 'stray', 'bogged', 'pillager', 'ghast', 'blaze', 'shulker', 'witch', 'breeze'
]);

const BREEDABLE_ANIMALS = {
  cow: ['wheat'],
  mooshroom: ['wheat'],
  sheep: ['wheat'],
  goat: ['wheat'],
  pig: ['carrot', 'carrots', 'potato', 'potatoes', 'beetroot'],
  chicken: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds', 'torchflower_seeds'],
  rabbit: ['carrot', 'carrots', 'golden_carrot', 'dandelion'],
  hoglin: ['crimson_fungus'],
  bee: ['dandelion', 'poppy', 'oxeye_daisy', 'cornflower', 'allium'],
  turtle: ['seagrass'],
  wolf: ['beef', 'cooked_beef', 'porkchop', 'cooked_porkchop', 'mutton', 'cooked_mutton', 'rotten_flesh']
};

const PASSIVE_MOBS = new Set([
  'cow', 'mooshroom', 'sheep', 'pig', 'chicken', 'rabbit', 'horse', 'donkey', 'mule',
  'llama', 'goat', 'camel', 'sniffer', 'armadillo', 'squid', 'glow_squid', 'bat', 'cat',
  'ocelot', 'parrot', 'fox', 'turtle', 'frog', 'allay', 'villager', 'wandering_trader',
  'iron_golem', 'snow_golem', 'bee', 'dolphin', 'axolotl', 'panda', 'polar_bear', 'wolf'
]);

function classifyEntity(entity) {
  if (!entity) return 'other';
  if (entity.type === 'player') return 'player';
  if (entity.type === 'object' && (entity.name === 'item' || entity.displayName === 'Item')) return 'item';
  if (entity.name === 'experience_orb' || entity.type === 'orb') return 'xp';
  const name = String(entity.name || '').toLowerCase();
  if (BOSS_MOBS.has(name)) return 'boss';
  if (HOSTILE_MOBS.has(name)) return 'hostile';
  if (PASSIVE_MOBS.has(name)) return 'passive';
  if (entity.type === 'hostile' || entity.kind === 'Hostile mobs') return 'hostile';
  if (entity.type === 'passive' || entity.type === 'animal' || entity.kind === 'Passive mobs') return 'passive';
  return 'other';
}

module.exports = {
  SUPPORTED_VERSIONS,
  parseMcVersion,
  createVersionCompat,
  classifyEntity,
  HOSTILE_MOBS,
  BOSS_MOBS,
  PASSIVE_MOBS,
  UNDEAD_MOBS,
  ARTHROPOD_MOBS,
  RANGED_THREATS,
  BREEDABLE_ANIMALS,
  BAD_FOODS
};
