// Layar hasil balapan: klasemen, waktu, tombol main lagi / ganti kendaraan.
import { CONFIG } from '../config.js';
import { formatTime } from './HUD.js';

export class Results {
  constructor({ standings, raceTime, onRestart, onExit, exitLabel = 'Ganti Kendaraan' }) {
    this.standings = standings;
    this.raceTime = raceTime;
    this.root = document.createElement('div');
    this.root.id = 'results';
    this.root.className = 'results-screen';
    this.root.innerHTML = this.#template();
    document.body.appendChild(this.root);

    const restartButton = this.root.querySelector('#restart-race');
    if (onRestart) {
      restartButton.addEventListener('click', () => {
        if (this.root) onRestart();
      });
    } else {
      restartButton.remove();
    }
    const exitButton = this.root.querySelector('#change-vehicle');
    exitButton.textContent = exitLabel;
    exitButton.addEventListener('click', () => {
      if (this.root) onExit?.();
    });
  }

  #template() {
    const playerIndex = this.standings.findIndex((racer) => racer.isPlayer);
    const playerPlace = playerIndex >= 0 ? playerIndex + 1 : this.standings.length;

    const rows = this.standings
      .map(
        (racer, index) => `
        <li class="result-row ${racer.isPlayer ? 'is-player' : ''}" style="animation-delay:${
          index * 0.05
        }s">
          <span class="result-place">${index + 1}</span>
          <span class="result-dot" style="--dot:#${racer.color
            .toString(16)
            .padStart(6, '0')}"></span>
          <span class="result-name">${racer.name}</span>
          <span class="result-vehicle">${racer.vehicleName}</span>
          <span class="result-time">${
            racer.finished
              ? formatTime(racer.finishTime * 1000)
              : `Lap ${Math.min(racer.lap, CONFIG.LAPS)}/${CONFIG.LAPS}`
          }</span>
        </li>`
      )
      .join('');

    return `
      <div class="results-card">
        <p class="results-eyebrow">🏁 Balapan Selesai</p>
        <h1>Posisi ${playerPlace}<span> dari ${this.standings.length}</span></h1>
        <p class="results-time">Waktu kamu: <b>${formatTime(this.raceTime * 1000)}</b></p>
        <ol class="results-list">${rows}</ol>
        <div class="results-actions">
          <button id="restart-race" class="start-button" type="button">Main Lagi</button>
          <button id="change-vehicle" class="ghost-button" type="button">Ganti Kendaraan</button>
        </div>
      </div>
    `;
  }

  dispose() {
    if (!this.root) return;
    this.root.remove();
    this.root = null;
  }
}
