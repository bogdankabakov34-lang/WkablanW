'use strict';

const { Vec3 } = require('vec3');

/**
 * Исполнитель сценариев / макросов автоматизации для съёмки таймлапсов и видео.
 * Пример сценария:
 *   1. Применить пресет diamond_mine
 *   2. Ждать 300 сек (5 минут копать)
 *   3. Перейти к точке storage
 *   4. Включить auto_deposit и ждать 25 сек
 *   5. Применить пресет mobfarm и ждать 180 сек
 *   6. Повторить цикл!
 */
class MacroRunner {
  constructor(session) {
    this.session = session;
    this.running = false;
    this.loop = true;
    this.steps = [
      { id: 's1', type: 'apply_preset', value: 'diamond_mine', label: 'Запуск пресета: Алмазная шахта' },
      { id: 's2', type: 'wait_seconds', value: 45, label: 'Добыча ресурсов (45 сек)' },
      { id: 's3', type: 'goto_waypoint', value: 'storage', label: 'Возврат на склад (storage)' },
      { id: 's4', type: 'apply_preset', value: 'mobfarm', label: 'Переключение на Моб-ферму Pro' },
      { id: 's5', type: 'wait_seconds', value: 45, label: 'Фарм мобов и опыта (45 сек)' }
    ];
    this.currentStepIndex = -1;
    this.stepStartedAt = 0;
    this.cyclesCompleted = 0;
    this._timer = null;
  }

  setSteps(steps, loop = true) {
    if (!Array.isArray(steps)) return;
    this.steps = steps.map((s, idx) => ({
      id: s.id || `step_${idx + 1}`,
      type: s.type || 'wait_seconds',
      value: s.value ?? '',
      label: s.label || `${s.type}: ${s.value}`
    }));
    this.loop = Boolean(loop);
  }

  start() {
    if (!this.steps.length) return false;
    this.stop();
    this.running = true;
    this.currentStepIndex = 0;
    this.cyclesCompleted = 0;
    this.session.log('info', `[Макрос] Сценарий запущен (${this.steps.length} шагов, цикл: ${this.loop ? 'ДА' : 'НЕТ'})`);
    this._runCurrentStep();
    return true;
  }

  stop() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this.running) {
      this.session.log('info', '[Макрос] Сценарий остановлен');
    }
    this.running = false;
    this.currentStepIndex = -1;
  }

  _advance() {
    if (!this.running) return;
    this.currentStepIndex++;
    if (this.currentStepIndex >= this.steps.length) {
      this.cyclesCompleted++;
      if (this.loop) {
        this.currentStepIndex = 0;
      } else {
        this.stop();
        return;
      }
    }
    this._runCurrentStep();
  }

  _runCurrentStep() {
    if (!this.running) return;
    const step = this.steps[this.currentStepIndex];
    if (!step) {
      this.stop();
      return;
    }

    this.stepStartedAt = Date.now();
    this.session.log('info', `[Макрос #${this.currentStepIndex + 1}] ${step.label}`);

    switch (step.type) {
      case 'apply_preset':
        this.session.applyPreset(String(step.value));
        this._timer = setTimeout(() => this._advance(), 400);
        break;

      case 'enable_module': {
        const mod = this.session.modules.get(String(step.value));
        if (mod) mod.setEnabled(true, this.session);
        this._timer = setTimeout(() => this._advance(), 300);
        break;
      }

      case 'disable_module': {
        const mod = this.session.modules.get(String(step.value));
        if (mod) mod.setEnabled(false, this.session);
        this._timer = setTimeout(() => this._advance(), 300);
        break;
      }

      case 'goto_waypoint': {
        const wp = this.session.getWaypoint(String(step.value));
        if (wp && this.session.moveNear) {
          this.session.moveNear(new Vec3(wp.x, wp.y, wp.z), 2);
        }
        this._timer = setTimeout(() => this._advance(), 4000);
        break;
      }

      case 'chat':
        this.session.sendChat(String(step.value));
        this._timer = setTimeout(() => this._advance(), 500);
        break;

      case 'wait_seconds': {
        const sec = Math.max(1, Number(step.value) || 5);
        this._timer = setTimeout(() => this._advance(), sec * 1000);
        break;
      }

      default:
        this._timer = setTimeout(() => this._advance(), 500);
    }
  }

  getState() {
    const currentStep = this.currentStepIndex >= 0 ? this.steps[this.currentStepIndex] : null;
    let remainingSec = 0;
    if (this.running && currentStep?.type === 'wait_seconds') {
      const total = Math.max(1, Number(currentStep.value) || 5);
      remainingSec = Math.max(0, Math.ceil(total - (Date.now() - this.stepStartedAt) / 1000));
    }
    return {
      running: this.running,
      loop: this.loop,
      steps: this.steps,
      currentStepIndex: this.currentStepIndex,
      currentStep,
      remainingSec,
      cyclesCompleted: this.cyclesCompleted
    };
  }
}

module.exports = { MacroRunner };
