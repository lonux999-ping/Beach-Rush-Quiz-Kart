// Menu utama + lobby multiplayer: buat/gabung room, pilih kendaraan, ready, start.
import { CONFIG } from '../config.js';
import { Network } from '../core/Network.js';

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);

export class Lobby {
  constructor({ onSinglePlayer, onStartRace }) {
    this.onSinglePlayer = onSinglePlayer;
    this.onStartRace = onStartRace;
    this.network = null;
    this.room = null;
    this.name = 'Pemain';
    this.vehicle = 'sedan';
    this.view = 'menu'; // menu | online | room
    this.error = '';
    this.countdown = CONFIG.MULTIPLAYER.countdownSeconds;
    this._unsubs = [];

    this.root = document.createElement('div');
    this.root.id = 'lobby';
    this.root.className = 'lobby-screen';
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (event) => this.#onClick(event));
    this.#render();
  }

  #vehicleName(id) {
    return CONFIG.VEHICLES.find((vehicle) => vehicle.id === id)?.name ?? id;
  }

  #vehicleChips() {
    return CONFIG.VEHICLES.map(
      (vehicle) => `
      <button type="button" class="vehicle-chip ${
        vehicle.id === this.vehicle ? 'active' : ''
      }" data-action="vehicle" data-id="${vehicle.id}">
        <span class="chip-dot" style="--dot:#${vehicle.color
          .toString(16)
          .padStart(6, '0')}"></span>${vehicle.name}
      </button>`
    ).join('');
  }

  #playerList() {
    if (!this.room) return '';
    return this.room.players
      .map(
        (player) => `
      <li class="lobby-player ${player.id === this.network?.id ? 'is-me' : ''}">
        <span class="player-name">${escapeHtml(player.name)}</span>
        <span class="player-vehicle">${this.#vehicleName(player.vehicle)}</span>
        ${player.id === this.room.hostId ? '<span class="tag host">HOST</span>' : ''}
        <span class="tag ${player.ready ? 'ready' : ''}">${
          player.ready ? 'SIAP' : 'MENUNGGU'
        }</span>
      </li>`
      )
      .join('');
  }

  #render() {
    if (this.view === 'room' && this.room) {
      const me = this.room.players.find((player) => player.id === this.network?.id);
      const isHost = this.room.hostId === this.network?.id;
      const othersReady = this.room.players.every(
        (player) => player.id === this.room.hostId || player.ready
      );
      const canStart = isHost && othersReady && this.room.players.length >= 1;

      this.root.innerHTML = `
        <div class="lobby-card">
          <p class="eyebrow">Kode Room</p>
          <h1 class="room-code">${this.room.code}</h1>
          <p class="hint">Bagikan kode ini ke temanmu.</p>
          <ul class="player-list">
            ${this.#playerList()}
          </ul>
          <p class="field-label">Kendaraanmu</p>
          <div class="vehicle-chips">${this.#vehicleChips()}</div>
          <div class="lobby-actions">
            <button class="ghost-button" data-action="ready" type="button">${
              me?.ready ? 'Batal Siap' : 'Siap'
            }</button>
            ${
              isHost
                ? `<button class="start-button" data-action="start" type="button" ${
                    canStart ? '' : 'disabled'
                  }>Mulai Balapan</button>`
                : ''
            }
            <button class="ghost-button" data-action="leave" type="button">Keluar Room</button>
          </div>
          <p class="hint">${
            isHost
              ? othersReady
                ? 'Semua siap - mulai balapan!'
                : 'Tunggu semua pemain menekan Siap.'
              : 'Menunggu host memulai balapan...'
          }</p>
        </div>
      `;
      return;
    }

    if (this.view === 'online') {
      this.root.innerHTML = `
        <div class="lobby-card">
          <button class="back-link" data-action="back" type="button">← Kembali</button>
          <h1>Multiplayer</h1>
          <label class="field">Nama pemain
            <input id="player-name" maxlength="${CONFIG.MULTIPLAYER.maxNameLength}" value="${escapeHtml(
              this.name
            )}" autocomplete="off" />
          </label>
          <p class="field-label">Kendaraan</p>
          <div class="vehicle-chips">${this.#vehicleChips()}</div>
          <div class="join-row">
            <input id="room-code" class="room-code-input" placeholder="KODE ROOM" maxlength="4" autocomplete="off" />
            <button class="start-button small" data-action="join" type="button">Gabung</button>
          </div>
          <button class="ghost-button" data-action="create" type="button">Buat Room Baru</button>
          <p class="error-text">${escapeHtml(this.error)}</p>
          <p class="hint">${
            this.network?.connected ? 'Terhubung ke server.' : 'Menghubungkan ke server...'
          }</p>
        </div>
      `;
      return;
    }

    this.root.innerHTML = `
      <div class="menu-card">
        <p class="eyebrow">🏖️ Balapan santai di pantai</p>
        <h1>Beach Rush<br />Quiz Kart</h1>
        <p class="menu-sub">Kendarai kart, jawab quiz, tembak roket, dan jadi yang pertama finis!</p>
        <div class="menu-actions">
          <button class="start-button" data-action="solo" type="button">Main Sendiri</button>
          <button class="ghost-button" data-action="online" type="button">Multiplayer</button>
        </div>
      </div>
    `;
  }

  #openOnline() {
    this.view = 'online';
    this.error = '';
    this.#ensureNetwork();
    this.#render();
  }

  #ensureNetwork() {
    if (this.network) return;
    this.network = new Network();
    this._unsubs.push(
      this.network.on('connect', () => this.#render()),
      this.network.on('disconnect', () => {
        this.room = null;
        this.error = 'Koneksi ke server terputus.';
        this.#render();
      }),
      this.network.on('connect_error', () => {
        this.error = this.network.serverUrl
          ? `Gagal terhubung ke server ${this.network.serverUrl}`
          : 'Server multiplayer tidak ditemukan di alamat ini.';
        this.#render();
      }),
      this.network.on('room:state', (state) => {
        this.room = state;
        this.view = 'room';
        this.#render();
      }),
      this.network.on('race:countdown', (payload) => {
        this.countdown = payload.seconds;
      }),
      this.network.on('race:start', (payload) => this.#onRaceStart(payload))
    );
  }

  #onRaceStart(payload) {
    if (!this.network) return;
    const roster = payload.grid ?? [];
    const me = roster.find((entry) => entry.id === this.network.id);
    if (!me) return;
    this.onStartRace({
      network: this.network,
      playerId: this.network.id,
      roomCode: this.room?.code ?? '',
      roster,
      countdown: this.countdown,
      vehicleType: me.vehicle,
    });
  }

  #readForm() {
    const nameInput = this.root.querySelector('#player-name');
    if (nameInput && nameInput.value.trim()) this.name = nameInput.value.trim();
  }

  async #createRoom() {
    this.#readForm();
    const response = await this.network.request('room:create', {
      name: this.name,
      vehicle: this.vehicle,
    });
    if (!response.ok) {
      this.error = response.error;
      this.#render();
    }
  }

  async #joinRoom() {
    this.#readForm();
    const code = this.root.querySelector('#room-code')?.value?.trim().toUpperCase();
    if (!code) {
      this.error = 'Masukkan kode room.';
      this.#render();
      return;
    }
    const response = await this.network.request('room:join', {
      code,
      name: this.name,
      vehicle: this.vehicle,
    });
    if (!response.ok) {
      this.error = response.error;
      this.#render();
    }
  }

  #toggleReady() {
    const me = this.room?.players.find((player) => player.id === this.network?.id);
    this.network.emit('room:ready', { ready: !me?.ready });
  }

  #leaveRoom() {
    this.network?.emit('room:leave');
    this.room = null;
    this.view = 'online';
    this.#render();
  }

  #backToMenu() {
    if (this.room) this.network?.emit('room:leave');
    this.room = null;
    this.network?.disconnect();
    this.network = null;
    this._unsubs = [];
    this.view = 'menu';
    this.#render();
  }

  #onClick(event) {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action;

    if (action === 'solo') {
      this.dispose();
      this.onSinglePlayer();
    } else if (action === 'online') {
      this.#openOnline();
    } else if (action === 'back') {
      this.#backToMenu();
    } else if (action === 'vehicle') {
      this.vehicle = actionElement.dataset.id;
      if (this.room) this.network.emit('room:setVehicle', { vehicle: this.vehicle });
      this.#render();
    } else if (action === 'create') {
      this.#createRoom();
    } else if (action === 'join') {
      this.#joinRoom();
    } else if (action === 'ready') {
      this.#toggleReady();
    } else if (action === 'start') {
      this.network.emit('room:start', { botFill: true });
    } else if (action === 'leave') {
      this.#leaveRoom();
    }
  }

  dispose({ keepNetwork = false } = {}) {
    for (const unsubscribe of this._unsubs) unsubscribe();
    this._unsubs = [];
    if (!keepNetwork) {
      this.network?.disconnect();
      this.network = null;
    }
    this.root.remove();
  }
}
