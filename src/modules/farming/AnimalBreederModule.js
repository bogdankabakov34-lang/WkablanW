'use strict';

const { BaseModule } = require('../../core/BaseModule');
const { BREEDABLE_ANIMALS } = require('../../core/versionCompat');

class AnimalBreederModule extends BaseModule {
  constructor() {
    super({
      id: 'animal_breeder',
      name: 'Animal Breeder & Rancher',
      category: 'farming',
      icon: '🐄',
      description: 'Разводит животных (коровы, овцы, свиньи, куры, кролики), автоматически стрижёт овец ножницами, доит коров и может прореживать стадо сверх лимита.',
      priority: 43,
      tickIntervalMs: 700,
      defaultEnabled: false,
      schema: [
        { key: 'radius', label: 'Радиус загона', type: 'number', default: 16, min: 4, max: 32, step: 2 },
        { key: 'breedAnimals', label: 'Кормить и разводить', type: 'boolean', default: true },
        { key: 'shearSheep', label: 'Авто-стрижка овец', type: 'boolean', default: true },
        { key: 'milkCows', label: 'Доить коров (при наличии вёдер)', type: 'boolean', default: false },
        { key: 'cullExcess', label: 'Забой лишних взрослых сверх лимита', type: 'boolean', default: false },
        { key: 'maxPerSpecies', label: 'Макс. животных одного вида', type: 'number', default: 20, min: 4, max: 100, step: 2 }
      ]
    });
    this._fedCooldown = new Map(); // entityId -> timestamp
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const pos = bot.entity.position;
    const now = Date.now();
    const animals = Object.values(bot.entities).filter((e) => {
      if (!e || e === bot.entity || !e.position) return false;
      const name = String(e.name || '').toLowerCase();
      return Boolean(BREEDABLE_ANIMALS[name]) && pos.distanceTo(e.position) <= this.settings.radius;
    });

    if (!animals.length) {
      this.statusText = 'Животных рядом нет';
      session.coordinator.release(this.id);
      return;
    }

    // Считаем популяцию по видам
    const counts = {};
    for (const a of animals) {
      const n = String(a.name).toLowerCase();
      counts[n] = (counts[n] || 0) + 1;
    }

    const items = bot.inventory.items();

    // 1. Стрижка овец
    if (this.settings.shearSheep) {
      const shears = items.find((i) => i.name === 'shears');
      const sheep = shears && animals.find((a) => String(a.name).toLowerCase() === 'sheep' && (now - (this._fedCooldown.get(`shear_${a.id}`) || 0) > 60000));
      if (sheep) {
        if (!session.coordinator.acquire(this.id, this.priority, 'Стрижка овцы', 5000)) return;
        const dist = pos.distanceTo(sheep.position);
        if (dist > 3.5 && session.moveNear) {
          this.statusText = `Иду к овце (${dist.toFixed(1)}м)`;
          session.moveNear(sheep.position, 2);
          return;
        }
        await bot.equip(shears, 'hand');
        await bot.useOn(sheep);
        this._fedCooldown.set(`shear_${sheep.id}`, now);
        this.incStat('sheared', 1);
        this.statusText = 'Подстриг овцу!';
        return;
      }
    }

    // 2. Дойка коров
    if (this.settings.milkCows) {
      const bucket = items.find((i) => i.name === 'bucket');
      const cow = bucket && animals.find((a) => String(a.name).toLowerCase() === 'cow');
      if (cow) {
        if (!session.coordinator.acquire(this.id, this.priority, 'Дойка коровы', 5000)) return;
        if (pos.distanceTo(cow.position) > 3.5 && session.moveNear) {
          session.moveNear(cow.position, 2);
          return;
        }
        await bot.equip(bucket, 'hand');
        await bot.useOn(cow);
        this.incStat('milked', 1);
        this.statusText = 'Подоил корову!';
        return;
      }
    }

    // 3. Кормление и разведение
    if (this.settings.breedAnimals) {
      for (const animal of animals) {
        const species = String(animal.name).toLowerCase();
        if (counts[species] >= this.settings.maxPerSpecies) continue;
        if (now - (this._fedCooldown.get(animal.id) || 0) < 300000) continue; // 5 минут КД размножения

        const allowedFoods = BREEDABLE_ANIMALS[species] || [];
        const food = items.find((i) => allowedFoods.includes(i.name));
        if (!food) continue;

        if (!session.coordinator.acquire(this.id, this.priority, `Разведение: ${species}`, 5000)) return;
        const dist = pos.distanceTo(animal.position);
        if (dist > 3.5 && session.moveNear) {
          this.statusText = `Несу корм для ${species} (${dist.toFixed(1)}м)`;
          session.moveNear(animal.position, 2);
          return;
        }

        await bot.equip(food, 'hand');
        await bot.useOn(animal);
        this._fedCooldown.set(animal.id, now);
        this.incStat('bred', 1);
        this.statusText = `Покормил ${species}!`;
        return;
      }
    }

    // 4. Забой лишних животных сверх лимита
    if (this.settings.cullExcess) {
      const excess = animals.find((a) => counts[String(a.name).toLowerCase()] > this.settings.maxPerSpecies);
      if (excess) {
        if (!session.coordinator.acquire(this.id, this.priority, `Прореживание стада: ${excess.name}`, 5000)) return;
        if (pos.distanceTo(excess.position) > 3.5 && session.moveNear) {
          session.moveNear(excess.position, 2.2);
          return;
        }
        const sword = items.find((i) => i.name.endsWith('_sword'));
        if (sword) await bot.equip(sword, 'hand');
        bot.attack(excess);
        this.incStat('culled', 1);
        this.statusText = `Прореживание: ${excess.name}`;
        return;
      }
    }

    this.statusText = `Загон OK (${animals.length} жив.)`;
    session.coordinator.release(this.id);
  }
}

module.exports = { AnimalBreederModule };
