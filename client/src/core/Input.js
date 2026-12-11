// Input keyboard + stik (Gamepad API) + kontrol sentuh. Menyimpan tombol aktif
// dan antrean pilihan quiz.
import { CONFIG } from '../config.js';

const BLOCKED_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
]);

export class Input {
  constructor(target = window) {
    this.target = target;
    this.down = new Set();
    this.touchDown = new Set();
    this.quizQueue = [];
    this._state = { throttle: 0, steer: 0, drift: false, useItem: false };
    this._padState = { throttle: 0, steer: 0, drift: false, useItem: false };
    // Status tombol A/B/X/Y frame sebelumnya (untuk deteksi tekan-sekali).
    this._padPrev = [false, false, false, false];

    this._onKeyDown = (event) => {
      this.down.add(event.code);
      if (!event.repeat) {
        const digit = /^Digit([1-4])$/.exec(event.code);
        if (digit) {
          this.quizQueue.push(Number(digit[1]) - 1);
          if (this.quizQueue.length > 16) this.quizQueue.shift();
        }
      }
      if (BLOCKED_KEYS.has(event.code)) event.preventDefault();
    };
    this._onKeyUp = (event) => {
      this.down.delete(event.code);
    };
    this._onBlur = () => this.down.clear();

    target.addEventListener('keydown', this._onKeyDown);
    target.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);

    this.#buildTouchControls();
  }

  // Tombol layar sentuh (tampil via CSS di perangkat sentuh).
  #buildTouchControls() {
    const controls = document.createElement('div');
    controls.className = 'touch-controls';
    controls.innerHTML = `
      <div class="touch-group">
        <button class="touch-button" data-code="KeyA" type="button">◀</button>
        <button class="touch-button" data-code="KeyD" type="button">▶</button>
      </div>
      <div class="touch-group">
        <button class="touch-button small" data-code="ShiftLeft" type="button">drift</button>
        <button class="touch-button small" data-code="Space" type="button">item</button>
        <button class="touch-button" data-code="KeyS" type="button">rem</button>
        <button class="touch-button" data-code="KeyW" type="button">gas</button>
      </div>
    `;

    for (const button of controls.querySelectorAll('[data-code]')) {
      const code = button.dataset.code;
      const press = (event) => {
        event.preventDefault();
        this.touchDown.add(code);
        button.classList.add('pressed');
      };
      const release = () => {
        this.touchDown.delete(code);
        button.classList.remove('pressed');
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('pointerleave', release);
    }

    document.body.appendChild(controls);
    this.touchControls = controls;
  }

  isDown(...codes) {
    return codes.some((code) => this.down.has(code) || this.touchDown.has(code));
  }

  // Baca stik pertama yang terhubung (standard mapping: Xbox/PS).
  #pollGamepad() {
    const state = this._padState;
    state.throttle = 0;
    state.steer = 0;
    state.drift = false;
    state.useItem = false;
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return state;

    let pad = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) return state;

    const G = CONFIG.GAMEPAD;
    const value = (index) => pad.buttons[index]?.value ?? 0;
    const pressed = (index) => Boolean(pad.buttons[index]?.pressed);

    const axis = pad.axes[G.steerAxis] ?? 0;
    let steer =
      Math.abs(axis) < G.deadzone
        ? 0
        : (axis - Math.sign(axis) * G.deadzone) / (1 - G.deadzone);
    if (pressed(G.dpadRight)) steer += 1;
    if (pressed(G.dpadLeft)) steer -= 1;
    state.steer = Math.max(-1, Math.min(1, steer));

    let throttle = value(G.throttleButton) - value(G.brakeButton);
    if (pressed(G.dpadUp)) throttle += 1;
    if (pressed(G.dpadDown)) throttle -= 1;
    state.throttle = Math.max(-1, Math.min(1, throttle));

    state.drift = pressed(G.driftButton);
    state.useItem = pressed(G.itemButton);

    // Tombol A/B/X/Y menjawab quiz 1-4 (tekan sekali per jawaban).
    for (let i = 0; i < 4; i++) {
      const isPressed = pressed(i);
      if (isPressed && !this._padPrev[i]) {
        this.quizQueue.push(i);
        if (this.quizQueue.length > 16) this.quizQueue.shift();
      }
      this._padPrev[i] = isPressed;
    }
    return state;
  }

  // Membaca input gerak ke objek yang sama tiap frame (tanpa alokasi baru).
  read(out = this._state) {
    const gas = this.isDown('KeyW', 'ArrowUp');
    const rem = this.isDown('KeyS', 'ArrowDown');
    const kiri = this.isDown('KeyA', 'ArrowLeft');
    const kanan = this.isDown('KeyD', 'ArrowRight');
    const pad = this.#pollGamepad();

    out.throttle = Math.max(
      -1,
      Math.min(1, (gas ? 1 : 0) + (rem ? -1 : 0) + pad.throttle)
    );
    out.steer = Math.max(
      -1,
      Math.min(1, (kanan ? 1 : 0) + (kiri ? -1 : 0) + pad.steer)
    );
    out.drift = this.isDown('ShiftLeft', 'ShiftRight') || pad.drift;
    out.useItem = this.isDown('Space') || pad.useItem;
    return out;
  }

  consumeQuizChoice() {
    return this.quizQueue.length ? this.quizQueue.shift() : null;
  }

  clearQuizChoices() {
    this.quizQueue.length = 0;
  }

  dispose() {
    this.target.removeEventListener('keydown', this._onKeyDown);
    this.target.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.touchControls?.remove();
  }
}
