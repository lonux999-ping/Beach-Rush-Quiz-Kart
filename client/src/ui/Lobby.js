// Menu utama + lobby LAN: host membuat room, teman bergabung dengan kode,
// lalu semua pemain siap dan host memulai balapan. Logika otoritatif berjalan
// di browser host; klien mengirim input dan menerima snapshot.
import { CONFIG } from '../config.js';
import { LanHost, LanClient } from '../multiplayer/lan.js';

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
    this.session = null;
    this.client = null;
    this.network = null;
    this.room = null;
    this.selfId = null;
    this.code = '';
    this.name = 'Pemain';
    this.vehicle = 'sedan';
    this.view = 'menu'; // menu | online | room
    this.mode = null; // host | guest
    this.connecting = false;
    this.error = '';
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
      <button type="button" class="vehicle-chip ${vehicle.id === this.vehicle ? 'active' : ''}" data-action="vehicle" data-id="${vehicle.id}">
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
      <li class="lobby-player ${player.id === this.selfId ? 'is-me' : ''}">
        <span class="player-name">${escapeHtml(player.name)}</span>
        <span class="player-vehicle">${this.#vehicleName(player.vehicle)}</span>
        ${player.isHost ? '<span class="tag host">HOST</span>' : ''}
        <span class="tag ${player.ready ? 'ready' : ''}">${player.ready ? 'SIAP' : 'MENUNGGU'}</span>
      </li>`
      )
      .join('');
  }

  #render() {
    if (this.view === 'room' && this.room) {
      const me = this.room.players.find((player) => player.id === this.selfId);
      const isHost = this.mode === 'host';
      const othersReady = this.room.players.every(
        (player) => player.id === this.selfId || player.ready
      );
      const canStart = isHost && othersReady && this.room.players.length > 0;

      this.root.innerHTML = `
        <div class="lobby-card">
          <p class="eyebrow">Kode LAN</p>
          <h1 class="room-code">${this.room.code}</h1>
          <p class="hint">Bagikan kode ini ke teman yang membuka game ini di WiFi yang sama.</p>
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
          <p class="error-text">${escapeHtml(this.error)}</p>
          <p class="hint">${
            isHost
              ? canStart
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
          <h1>Multiplayer LAN</h1>
          <label class="field">Nama pemain
            <input id="player-name" maxlength="${CONFIG.MULTIPLAYER.maxNameLength}" value="${escapeHtml(
              this.name
            )}" autocomplete="off" />
          </label>
          <p class="field-label">Kendaraan</p>
          <div class="vehicle-chips">${this.#vehicleChips()}</div>
          <div class="join-row">
            <input id="room-code" class="room-code-input" placeholder="KODE LAN" maxlength="${CONFIG.MULTIPLAYER.roomCodeLength}" autocomplete="off" />
            <button class="start-button small" data-action="join" type="button">Gabung</button>
          </div>
          <button class="ghost-button" data-action="create" type="button">Buat Room LAN</button>
          <p class="error-text">${escapeHtml(this.error)}</p>
          <p class="hint">${
            this.connecting
              ? 'Menghubungkan...'
              : 'Host membuat room, lalu teman memasukkan kode. Semua pemain harus di jaringan WiFi yang sama.'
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
          <button class="ghost-button" data-action="lan" type="button">Main di WiFi yang Sama</button>
        </div>
      </div>
    `;
  }

  #openOnline() {
    this.view = 'online';
    this.mode = null;
    this.error = '';
    this.connecting = false;
    this.#render();
  }

  #readForm() {
    const nameInput = this.root.querySelector('#player-name');
    if (nameInput && nameInput.value.trim()) this.name = nameInput.value.trim();
  }

  async #createRoom() {
    this.#readForm();
    this.mode = 'host';
    this.connecting = true;
    this.error = '';
    this.#render();

    try {
      this.session = await LanHost.create({
        name: this.name,
        vehicle: this.vehicle,
        callbacks: {
          onRoom: (room) => {
            this.room = room;
            this.selfId = room.you;
            this.view = 'room';
            this.connecting = false;
            this.#render();
          },
          onError: (message) => {
            this.error = message;
            this.connecting = false;
            this.#render();
          },
        },
      });

      if (!this.room) {
        this.room = {
          code: this.session.code,
          hostId: this.session.hostId,
          players: this.session.playersList(),
          you: this.session.hostId,
        };
        this.selfId = this.session.hostId;
        this.view = 'room';
        this.#render();
      }
    } catch (error) {
      this.mode = null;
      this.session = null;
      this.connecting = false;
      this.error = error?.message || 'Gagal membuka room LAN.';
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

    this.mode = 'guest';
    this.code = code;
    this.connecting = true;
    this.error = '';
    this.#render();

    const client = new LanClient(
      code,
      this.name,
      this.vehicle,
      {
        onRoom: (room) => {
          this.room = room;
          this.selfId = room.you;
          this.view = 'room';
          this.connecting = false;
          this.network = client.network();
          this.#render();
        },
        onRaceStart: (payload) => this.#onGuestRaceStart(payload),
        onError: (message) => {
          this.error = message;
          this.connecting = false;
          this.#render();
        },
        onClose: (message) => {
          this.client?.disconnect();
          this.client = null;
          this.network = null;
          this.room = null;
          this.mode = null;
          this.connecting = false;
          this.error = message;
          this.view = 'online';
          this.#render();
        },
      }
    );

    this.client = client;
    try {
      const room = await client.start();
      this.client = client;
      this.network = client.network();
      this.room = room;
      this.selfId = room.you;
      this.view = 'room';
      this.connecting = false;
      this.#render();
    } catch (error) {
      this.client = null;
      this.network = null;
      this.mode = null;
      this.connecting = false;
      this.error = error?.message || 'Gagal bergabung ke room LAN.';
      this.#render();
    }
  }

  #onGuestRaceStart(payload) {
    if (!this.client) return;
    const network = this.client.network();
    this.onStartRace({
      network,
      playerId: network.id,
      roomCode: this.room?.code ?? this.code,
      roster: payload.grid,
      countdown: payload.countdown,
      vehicleType: this.vehicle,
      session: this.client,
    });
  }

  #startRace() {
    if (this.mode !== 'host' || !this.session) return;
    this.error = '';
    let prepared;
    try {
      prepared = this.session.prepareRace();
    } catch (error) {
      console.error('[lan] gagal menyiapkan balapan:', error);
      this.error = `Gagal mulai balapan: ${error?.message ?? error}`;
      this.#render();
      return;
    }
    if (!prepared.ok) {
      this.error = prepared.message;
      this.#render();
      return;
    }

    try {
      this.onStartRace({
        network: prepared.network,
        playerId: this.session.hostId,
        roomCode: this.session.code,
        roster: prepared.roster,
        countdown: prepared.countdown,
        vehicleType: this.vehicle,
        session: this.session,
        beginRace: prepared.begin,
      });
    } catch (error) {
      console.error('[lan] gagal membuka game host:', error);
      this.error = `Gagal membuka game: ${error?.message ?? error}`;
      this.session.cancelRace?.();
      this.#render();
    }
  }

  #toggleReady() {
    const me = this.room?.players.find((player) => player.id === this.selfId);
    if (!me) return;
    const next = !me.ready;

    if (this.mode === 'host') this.session.setPlayerReady(this.session.hostId, next);
    else this.client.sendRaw({ type: 'ready', ready: next });

    me.ready = next;
    this.#render();
  }

  #setVehicle(vehicle) {
    this.vehicle = vehicle;
    if (this.mode === 'host') this.session.setPlayerVehicle(this.session.hostId, vehicle);
    else this.client.sendRaw({ type: 'vehicle', vehicle });

    const me = this.room?.players.find((player) => player.id === this.selfId);
    if (me) me.vehicle = vehicle;
    this.#render();
  }

  #leaveRoom() {
    if (this.mode === 'host') this.session?.leave();
    else this.client?.disconnect();
    this.session = null;
    this.client = null;
    this.network = null;
    this.room = null;
    this.selfId = null;
    this.mode = null;
    this.code = '';
    this.connecting = false;
    this.error = '';
    this.view = 'online';
    this.#render();
  }

  #backToMenu() {
    if (this.mode === 'host') this.session?.leave();
    else this.client?.disconnect();
    this.session = null;
    this.client = null;
    this.network = null;
    this.room = null;
    this.selfId = null;
    this.mode = null;
    this.connecting = false;
    this.error = '';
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
    } else if (action === 'lan') {
      this.#openOnline();
    } else if (action === 'back') {
      this.#backToMenu();
    } else if (action === 'vehicle') {
      this.#setVehicle(actionElement.dataset.id);
    } else if (action === 'create') {
      this.#createRoom();
    } else if (action === 'join') {
      this.#joinRoom();
    } else if (action === 'ready') {
      this.#toggleReady();
    } else if (action === 'start') {
      this.#startRace();
    } else if (action === 'leave') {
      this.#leaveRoom();
    }
  }

  dispose({ keepNetwork = false } = {}) {
    if (!keepNetwork) {
      if (this.mode === 'host') this.session?.leave();
      else this.client?.disconnect();
    }
    this.root.remove();
  }
}