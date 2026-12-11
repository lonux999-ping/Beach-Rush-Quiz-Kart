// HUD balapan: lap, posisi, timer, speedometer, minimap, item slot, countdown.
import { clamp } from '../core/MathUtils.js';

const ORDINALS = ['1st', '2nd', '3rd'];

export function formatOrdinal(value) {
  return ORDINALS[value - 1] ?? `${value}th`;
}

export function formatTime(ms) {
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const tenths = Math.floor((total % 1000) / 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export class HUD {
  constructor({ track, laps }) {
    this.track = track;
    this.laps = laps;
    this.root = document.getElementById('hud');
    this._countdown = null;
    this._minimapTimer = 0;

    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-pill"><span class="hud-label">LAP</span><b id="hud-lap">1/${laps}</b></div>
        <div class="hud-pill"><b id="hud-position">1st</b><span class="hud-label" id="hud-total">/ 8</span></div>
        <div class="hud-pill" id="hud-timer">00:00.0</div>
        <div class="hud-spacer"></div>
        <button id="sound-toggle" class="sound-toggle" type="button" aria-label="Suara">🔊</button>
        <div id="fps" class="badge">-- FPS</div>
      </div>
      <canvas id="minimap" class="minimap" width="220" height="220"></canvas>
      <div id="item-slot" class="item-slot" title="Item (Fase 4)">?</div>
      <div class="hud-bottom">
        <div class="speedo">
          <div class="speedo-value"><span id="speed-value">0</span><span class="speedo-unit">km/h</span></div>
          <div class="speedo-bar"><i id="speed-fill"></i></div>
        </div>
      </div>
      <div class="controls">
        <span><b>W/S</b> gas / rem</span>
        <span><b>A/D</b> belok</span>
        <span><b>Shift</b> drift</span>
        <span><b>Space</b> item</span>
        <span><b>1-4</b> jawab quiz</span>
        <span><b>🎮</b> stik didukung</span>
      </div>
      <div id="fun-fact" class="fun-fact"></div>
      <div id="countdown" class="countdown"></div>
    `;

    this.lapElement = this.root.querySelector('#hud-lap');
    this.positionElement = this.root.querySelector('#hud-position');
    this.totalElement = this.root.querySelector('#hud-total');
    this.timerElement = this.root.querySelector('#hud-timer');
    this.fpsElement = this.root.querySelector('#fps');
    this.soundButton = this.root.querySelector('#sound-toggle');
    this.speedElement = this.root.querySelector('#speed-value');
    this.speedFill = this.root.querySelector('#speed-fill');
    this.countdownElement = this.root.querySelector('#countdown');
    this.minimap = this.root.querySelector('#minimap');
    this.ctx = this.minimap.getContext('2d');
    this.itemElement = this.root.querySelector('#item-slot');
    this.funFactElement = this.root.querySelector('#fun-fact');
    this._item = null;
    this._funFactTimer = 0;

    this.#prepareMinimap();
  }

  #prepareMinimap() {
    const canvas = this.minimap;
    const padding = 18;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const sample of this.track.samples) {
      minX = Math.min(minX, sample.position.x);
      maxX = Math.max(maxX, sample.position.x);
      minZ = Math.min(minZ, sample.position.z);
      maxZ = Math.max(maxZ, sample.position.z);
    }

    const spanX = Math.max(maxX - minX, 1);
    const spanZ = Math.max(maxZ - minZ, 1);
    const scale = Math.min(
      (canvas.width - padding * 2) / spanX,
      (canvas.height - padding * 2) / spanZ
    );
    const offsetX = (canvas.width - spanX * scale) / 2 - minX * scale;
    const offsetY = (canvas.height - spanZ * scale) / 2 - minZ * scale;
    this._map = { scale, offsetX, offsetY };

    const path = new Path2D();
    this.track.samples.forEach((sample, index) => {
      const x = sample.position.x * scale + offsetX;
      const y = sample.position.z * scale + offsetY;
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    path.closePath();
    this._trackPath = path;
  }

  setFps(fps) {
    if (this.fpsElement) this.fpsElement.textContent = `${fps} FPS`;
  }

  setMuted(muted) {
    if (this.soundButton) this.soundButton.textContent = muted ? '🔇' : '🔊';
  }

  setItem(item) {
    if (item === this._item) return;
    this._item = item;
    this.itemElement.textContent = item === 'boost' ? '⚡' : item === 'rocket' ? '🚀' : '?';
    this.itemElement.classList.toggle('has-item', Boolean(item));
  }

  showFunFact(text) {
    this.funFactElement.textContent = text;
    this.funFactElement.classList.add('show');
    this._funFactTimer = 2.2;
  }

  update({
    countdown,
    lap,
    laps,
    place,
    totalRacers,
    timeMs,
    speedKmh,
    speedRatio,
  }, dt = 0) {
    this.lapElement.textContent = `${lap}/${laps}`;
    this.positionElement.textContent = formatOrdinal(place);
    this.totalElement.textContent = `/ ${totalRacers}`;
    this.timerElement.textContent = formatTime(timeMs);
    this.speedElement.textContent = String(speedKmh);
    this.speedFill.style.width = `${Math.round(clamp(speedRatio, 0, 1) * 100)}%`;
    this.#setCountdown(countdown);

    if (this._funFactTimer > 0) {
      this._funFactTimer -= dt;
      if (this._funFactTimer <= 0) this.funFactElement.classList.remove('show');
    }
  }

  #setCountdown(value) {
    if (value === this._countdown) return;
    this._countdown = value;
    const element = this.countdownElement;
    if (!value) {
      element.className = 'countdown';
      element.textContent = '';
      return;
    }
    element.textContent = value;
    element.className = 'countdown';
    void element.offsetWidth; // restart animasi CSS
    element.classList.add(value === 'GO!' ? 'go' : 'tick');
  }

  drawMinimap(racers, dt) {
    this._minimapTimer -= dt;
    if (this._minimapTimer > 0) return;
    this._minimapTimer = 1 / 12;

    const ctx = this.ctx;
    const canvas = this.minimap;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(18, 46, 60, 0.48)';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, 22);
      ctx.fill();
    } else {
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 11;
    ctx.stroke(this._trackPath);
    ctx.strokeStyle = '#ffd9a3';
    ctx.lineWidth = 3;
    ctx.stroke(this._trackPath);

    for (const racer of racers) {
      const position = racer.vehicle.position;
      const x = position.x * this._map.scale + this._map.offsetX;
      const y = position.z * this._map.scale + this._map.offsetY;
      ctx.beginPath();
      ctx.arc(x, y, racer.isPlayer ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = racer.isPlayer
        ? '#ff6b52'
        : `#${racer.color.toString(16).padStart(6, '0')}`;
      ctx.fill();
      if (racer.isPlayer) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }
  }

  dispose() {
    this.root.innerHTML = '';
  }
}
