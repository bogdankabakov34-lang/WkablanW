'use strict';

const { Vec3 } = require('vec3');
const { BaseModule } = require('../../core/BaseModule');

class WaypointRunnerModule extends BaseModule {
  constructor() {
    super({
      id: 'waypoint_runner',
      name: 'Waypoints & Patrol Route',
      category: 'utility',
      icon: '🧭',
      description: 'Циклический патруль по сохранённым точкам маршрута (Waypoints) с паузами на каждой точке — удобно для обхода нескольких ферм!',
      priority: 25,
      tickIntervalMs: 800,
      defaultEnabled: false,
      schema: [
        { key: 'routeNames', label: 'Точки маршрута (через запятую)', type: 'list', default: ['home', 'mobfarm', 'storage'] },
        { key: 'dwellSeconds', label: 'Пауза на каждой точке (сек)', type: 'number', default: 10, min: 0, max: 300, step: 5 },
        { key: 'loop', label: 'Зациклить маршрут', type: 'boolean', default: true }
      ]
    });
    this._currentIndex = 0;
    this._arrivedAt = 0;
  }

  async onTick(session) {
    const bot = session.bot;
    if (!bot?.entity) return;

    const route = this.settings.routeNames;
    if (!route.length) {
      this.statusText = 'Маршрут пуст';
      return;
    }

    if (this._currentIndex >= route.length) {
      if (this.settings.loop) this._currentIndex = 0;
      else {
        this.statusText = 'Маршрут завершён';
        return;
      }
    }

    const wpName = route[this._currentIndex];
    const wp = session.getWaypoint?.(wpName);
    if (!wp) {
      this.statusText = `Точка "${wpName}" не задана`;
      this._currentIndex++;
      return;
    }

    const target = new Vec3(wp.x, wp.y, wp.z);
    const dist = bot.entity.position.distanceTo(target);

    if (dist <= 3.0) {
      if (!this._arrivedAt) {
        this._arrivedAt = Date.now();
        this.incStat('waypointsReached', 1);
      }
      const elapsedSec = (Date.now() - this._arrivedAt) / 1000;
      if (elapsedSec >= this.settings.dwellSeconds) {
        this._arrivedAt = 0;
        this._currentIndex++;
      } else {
        this.statusText = `На точке ${wpName} (${Math.ceil(this.settings.dwellSeconds - elapsedSec)}с)`;
      }
      session.coordinator.release(this.id);
      return;
    }

    if (!session.coordinator.acquire(this.id, this.priority, `Маршрут → ${wpName}`, 12000)) {
      this.statusText = 'Пауза (занят делом)';
      return;
    }

    this.statusText = `Иду к ${wpName} (${dist.toFixed(1)}м)`;
    if (session.moveNear) session.moveNear(target, 2);
  }
}

module.exports = { WaypointRunnerModule };
