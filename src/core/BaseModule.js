'use strict';

class BaseModule {
  constructor(meta) {
    this.id = meta.id;
    this.name = meta.name;
    this.category = meta.category; // combat | survival | mining | farming | logistics | utility
    this.icon = meta.icon || '⚙';
    this.description = meta.description || '';
    this.priority = meta.priority ?? 50;
    this.tickIntervalMs = meta.tickIntervalMs ?? 300;
    this.schema = Array.isArray(meta.schema) ? meta.schema : [];

    this.enabled = Boolean(meta.defaultEnabled);
    this.settings = {};
    for (const field of this.schema) {
      this.settings[field.key] = Array.isArray(field.default)
        ? [...field.default]
        : field.default;
    }

    this.stats = {};
    this.statusText = 'Выключен';
    this._running = false;
    this._lastTickAt = 0;
  }

  /**
   * Включает или выключает модуль.
   */
  setEnabled(value, session) {
    const next = Boolean(value);
    if (next === this.enabled) return;
    this.enabled = next;
    if (next) {
      this.statusText = 'Активен';
      try {
        this.onEnable(session);
      } catch (err) {
        session?.log('error', `[${this.name}] Ошибка включения: ${err.message}`);
      }
    } else {
      this.statusText = 'Выключен';
      session?.coordinator?.release(this.id);
      try {
        this.onDisable(session);
      } catch (err) {
        session?.log('error', `[${this.name}] Ошибка выключения: ${err.message}`);
      }
    }
  }

  /**
   * Обновляет настройки модуля с валидацией по schema.
   */
  updateSettings(patch) {
    if (!patch || typeof patch !== 'object') return;
    const byKey = new Map(this.schema.map((f) => [f.key, f]));
    for (const [key, val] of Object.entries(patch)) {
      const def = byKey.get(key);
      if (!def) continue;
      if (def.type === 'boolean') {
        this.settings[key] = Boolean(val);
      } else if (def.type === 'number') {
        let num = Number(val);
        if (Number.isNaN(num)) continue;
        if (typeof def.min === 'number') num = Math.max(def.min, num);
        if (typeof def.max === 'number') num = Math.min(def.max, num);
        this.settings[key] = num;
      } else if (def.type === 'select') {
        const allowed = (def.options || []).map((o) => (typeof o === 'string' ? o : o.value));
        if (!allowed.length || allowed.includes(val)) {
          this.settings[key] = val;
        }
      } else if (def.type === 'list') {
        if (Array.isArray(val)) {
          this.settings[key] = val.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
        } else if (typeof val === 'string') {
          this.settings[key] = val.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        }
      } else {
        this.settings[key] = String(val ?? '');
      }
    }
  }

  incStat(key, delta = 1) {
    this.stats[key] = (this.stats[key] || 0) + delta;
  }

  /**
   * Безопасный вызов тика (гарантирует отсутствие параллельного наложения тиков).
   */
  async runTick(session) {
    if (!this.enabled) return;
    const now = Date.now();
    if (this._running) return;
    if (now - this._lastTickAt < this.tickIntervalMs) return;

    this._running = true;
    this._lastTickAt = now;
    try {
      await this.onTick(session);
    } catch (err) {
      // Не спамим в лог частыми ошибками прерывания пути
      if (err && !/PathStopped|GoalChanged|Aborted|Digging aborted/i.test(err.message || '')) {
        session?.log('warn', `[${this.name}] ${err.message}`);
      }
    } finally {
      this._running = false;
    }
  }

  // Хуки жизненного цикла (переопределяются в наследниках)
  onEnable(_session) {}
  onDisable(_session) {}
  async onTick(_session) {}
  onEvent(_eventName, _args, _session) {}

  serialize() {
    return {
      id: this.id,
      name: this.name,
      category: this.category,
      icon: this.icon,
      description: this.description,
      priority: this.priority,
      enabled: this.enabled,
      statusText: this.statusText,
      settings: this.settings,
      schema: this.schema,
      stats: this.stats
    };
  }
}

module.exports = { BaseModule };
