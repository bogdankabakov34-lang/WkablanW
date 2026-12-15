'use strict';

/**
 * Координатор действий (приоритетный мьютекс) для модулей бота.
 * Предотвращает конфликты между модулями за pathfinder, слоты рук и взгляд.
 *
 * Рекомендуемая шкала приоритетов:
 *   100 — Экстренное выживание (AutoFlee / Lava / Low HP)
 *    95 — AutoTotem / AutoEat (еда и зелья)
 *    85 — PvE Combat (KillAura, AutoShield, AutoBow)
 *    75 — MobGrinder / XpMending
 *    65 — Логистика (AutoDeposit, AutoCraftSmelt)
 *    55 — Сбор лута (AutoLoot)
 *    45 — Фарм (CropFarmer, TreeChopper, AnimalBreeder, AutoFisher)
 *    40 — Шахта (OreVeinMiner, AutoMine)
 *    25 — Маршруты (WaypointRunner)
 *    10 — Утилиты (AntiAFK)
 */
class ActionCoordinator {
  constructor() {
    this.owner = null;
    this.priority = -1;
    this.acquiredAt = 0;
    this.timeoutMs = 10000;
    this.label = 'Ожидание';
  }

  _expireIfStale() {
    if (this.owner && Date.now() - this.acquiredAt > this.timeoutMs) {
      this.owner = null;
      this.priority = -1;
      this.label = 'Ожидание';
    }
  }

  /**
   * Пытается захватить управление на задачу с указанным приоритетом.
   * Возвращает true если задача получила управление.
   */
  acquire(ownerId, priority, label = '', timeoutMs = 12000) {
    this._expireIfStale();
    if (!this.owner || this.owner === ownerId || priority > this.priority) {
      this.owner = ownerId;
      this.priority = priority;
      this.acquiredAt = Date.now();
      this.timeoutMs = timeoutMs;
      this.label = label || ownerId;
      return true;
    }
    return false;
  }

  /**
   * Обновляет таймер аренды для текущего владельца.
   */
  heartbeat(ownerId, label) {
    if (this.owner === ownerId) {
      this.acquiredAt = Date.now();
      if (label) this.label = label;
    }
  }

  /**
   * Освобождает управление (только если владелец совпадает или force=true).
   */
  release(ownerId, force = false) {
    if (force || this.owner === ownerId) {
      this.owner = null;
      this.priority = -1;
      this.label = 'Ожидание';
    }
  }

  /**
   * Может ли модуль с таким приоритетом выполнять действия прямо сейчас?
   */
  canRun(ownerId, priority) {
    this._expireIfStale();
    return !this.owner || this.owner === ownerId || priority > this.priority;
  }

  getState() {
    this._expireIfStale();
    return {
      owner: this.owner,
      priority: this.priority,
      label: this.label
    };
  }
}

module.exports = { ActionCoordinator };
