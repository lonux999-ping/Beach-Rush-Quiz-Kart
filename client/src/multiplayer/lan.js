// Multiplayer LAN: host otoritatif di browser satu pemain, koneksi WebRTC
// melalui PeerJS untuk signaling. Antar pemain di jaringan yang sama dihubungkan
// langsung (data channel), tanpa server game.
import { Peer } from 'peerjs';
import { CONFIG } from '../config.js';
import { GameLoop } from './gameLoop.js';

const CODE_LENGTH = CONFIG.MULTIPLAYER.roomCodeLength;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_TIMEOUT_MS = 12000;
const JOIN_TIMEOUT_MS = 15000;
const BOT_TYPES = ['sedan', 'jeep', 'motorcycle'];

function randomCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function sanitizeName(name) {
  if (typeof name !== 'string') return 'Pemain';
  const clean = name.replace(/[<>&"']/g, '').trim().slice(0, CONFIG.MULTIPLAYER.maxNameLength);
  return clean || 'Pemain';
}

function normalizeVehicle(vehicle) {
  return CONFIG.VEHICLES.some((entry) => entry.id === vehicle) ? vehicle : 'sedan';
}

function describePeerError(error) {
  switch (error?.type) {
    case 'unavailable-id':
      return 'Kode room baru saja dipakai. Coba buat room lagi.';
    case 'unavailable-peer':
      return 'Kode room tidak ditemukan. Pastikan host masih membuka room dan kode sudah benar.';
    case 'network':
      return 'Tidak ada koneksi internet untuk signaling PeerJS.';
    case 'server-error':
    case 'socket-error':
      return 'Server sinyal PeerJS sedang bermasalah. Coba lagi sebentar.';
    default:
      return error?.message || 'Gagal terhubung ke multiplayer LAN.';
  }
}

export class EventBus {
  constructor() {
    this.handlers = new Map();
  }

  on(event, handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(handler);
    return () => this.handlers.get(event)?.delete(handler);
  }

  emit(event, payload) {
    for (const handler of this.handlers.get(event) ?? []) {
      try {
        handler(payload);
      } catch (error) {
        console.error('[lan] handler event gagal:', error);
      }
    }
  }

  clear() {
    this.handlers.clear();
  }
}

function openPeer(code) {
  return new Promise((resolve, reject) => {
    const peer = new Peer(code);
    const timer = setTimeout(() => {
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      reject(Object.assign(new Error('Timeout sinyal PeerJS.'), { type: 'timeout' }));
    }, PEER_TIMEOUT_MS);

    peer.once('open', (id) => {
      clearTimeout(timer);
      resolve(peer);
    });
    peer.once('error', (error) => {
      clearTimeout(timer);
      try {
        peer.destroy();
      } catch {
        // ignore
      }
      reject(error);
    });
  });
}

export class LanHost {
  static async create({ name, vehicle, callbacks = {} } = {}) {
    const host = new LanHost(name, vehicle, callbacks);
    await host.start();
    return host;
  }

  constructor(name, vehicle, callbacks = {}) {
    this.callbacks = callbacks;
    this.hostName = sanitizeName(name);
    this.hostVehicle = normalizeVehicle(vehicle);
    this.peer = null;
    this.code = null;
    this.hostId = null;
    this.players = new Map();
    this.connections = new Map();
    this.loop = null;
    this.bus = new EventBus();
    this.racing = false;
    this.closed = false;
  }

  async start() {
    let lastError = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = randomCode();
      try {
        this.peer = await openPeer(code);
        this.code = this.peer.id;
        this.hostId = this.peer.id;
        this.players.set(this.hostId, {
          id: this.hostId,
          name: this.hostName,
          vehicle: this.hostVehicle,
          ready: true,
        });
        this.#bindPeer();
        this.callbacks.onRoom?.({
          code: this.code,
          hostId: this.hostId,
          players: this.#playersPayload(),
          you: this.hostId,
        });
        return;
      } catch (error) {
        lastError = error;
        if (error?.type !== 'unavailable-id') {
          throw new Error(describePeerError(error));
        }
      }
    }

    throw new Error('Gagal membuat kode room: kode terus dipakai. Coba lagi.');
  }

  #bindPeer() {
    this.peer.on('connection', (connection) => this.#onConnection(connection));
    this.peer.on('disconnected', () => {
      if (this.closed) return;
      try {
        this.peer.reconnect();
      } catch {
        // PeerJS akan mencoba lagi; tampilkan error bila tetap gagal.
      }
    });
    this.peer.on('error', (error) => {
      if (this.closed) return;
      if (error?.type === 'unavailable-id') {
        this.callbacks.onError?.('Kode room bentrok. Tutup room ini dan buat room baru.');
        return;
      }
      this.callbacks.onError?.(describePeerError(error));
    });
  }

  #onConnection(connection) {
    if (this.closed) return;
    if (this.racing) {
      try {
        connection.send({ type: 'error', message: 'Balapan sedang berjalan.' });
        connection.close();
      } catch {
        // ignore
      }
      return;
    }

    this.connections.set(connection.peer, connection);
    connection.on('data', (data) => this.#onMessage(connection.peer, data));
    connection.on('close', () => this.#handleDisconnect(connection.peer));
    connection.on('error', () => this.#handleDisconnect(connection.peer));
  }

  #onMessage(peerId, data) {
    if (!data || typeof data !== 'object') return;

    // Event game (input, jawaban quiz, pemakaian item) ditujukan ke loop host.
    if (data.event) {
      if (!this.loop) return;
      if (data.event === 'player:input') this.loop.handleInput(peerId, data.payload);
      else if (data.event === 'quiz:answer') this.loop.handleQuizAnswer(peerId, data.payload);
      else if (data.event === 'item:use') this.loop.handleItemUse(peerId);
      return;
    }

    if (data.type === 'join') this.#handleJoin(peerId, data);
    else if (data.type === 'ready') this.#setPlayerReady(peerId, data.ready);
    else if (data.type === 'vehicle') this.#setPlayerVehicle(peerId, data.vehicle);
  }

  #handleJoin(peerId, data) {
    if (this.racing) {
      this.#sendTo(peerId, { type: 'error', message: 'Balapan sedang berjalan.' });
      return;
    }
    if (this.players.size >= CONFIG.MAX_PLAYERS) {
      this.#sendTo(peerId, { type: 'error', message: 'Room penuh.' });
      return;
    }

    const exists = this.players.has(peerId);
    this.players.set(peerId, {
      id: peerId,
      name: sanitizeName(data.name),
      vehicle: normalizeVehicle(data.vehicle),
      ready: Boolean(exists ? this.players.get(peerId).ready : false),
    });

    this.#sendTo(peerId, {
      type: 'joined',
      code: this.code,
      hostId: this.hostId,
      players: this.#playersPayload(),
      you: peerId,
    });
    this.#broadcastRoom();
  }

  #setPlayerReady(peerId, ready) {
    const player = this.players.get(peerId);
    if (!player) return;
    player.ready = Boolean(ready);
    this.#broadcastRoom();
  }

  #setPlayerVehicle(peerId, vehicle) {
    const player = this.players.get(peerId);
    if (!player) return;
    player.vehicle = normalizeVehicle(vehicle);
    this.#broadcastRoom();
  }

  #handleDisconnect(peerId) {
    if (!this.connections.delete(peerId)) return;
    if (!this.players.has(peerId)) return;

    this.players.delete(peerId);
    if (this.racing && this.loop) this.loop.convertToBot(peerId);
    this.#broadcastRoom();
  }

  #playersPayload() {
    return [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      vehicle: player.vehicle,
      ready: player.ready,
      isHost: player.id === this.hostId,
    }));
  }

  #broadcastRoom() {
    const players = this.#playersPayload();
    for (const connection of this.connections.values()) {
      if (connection.peer === this.hostId || !connection.open) continue;
      try {
        connection.send({
          type: 'room',
          code: this.code,
          hostId: this.hostId,
          players,
          you: connection.peer,
        });
      } catch {
        // Koneksi mungkin sudah tertutup; 'close' akan menanggapi.
      }
    }

    // Host juga perlu daftar pemain terbaru untuk UI (tombol mulai/ready).
    this.callbacks.onRoom?.({
      code: this.code,
      hostId: this.hostId,
      players,
      you: this.hostId,
    });
  }

  #sendTo(peerId, message) {
    const connection = this.connections.get(peerId);
    if (!connection?.open) return;
    try {
      connection.send(message);
    } catch {
      // ignore
    }
  }

  #buildRoster(humans) {
    const roster = humans.map((player, index) => ({
      id: player.id,
      name: player.name,
      vehicle: player.vehicle,
      isBot: false,
      slot: index,
    }));

    let index = 0;
    while (roster.length < CONFIG.MAX_PLAYERS) {
      roster.push({
        id: `bot-${index + 1}`,
        name: CONFIG.BOTS.names[index % CONFIG.BOTS.names.length],
        vehicle: BOT_TYPES[index % BOT_TYPES.length],
        isBot: true,
        slot: roster.length,
        difficulty:
          CONFIG.BOTS.difficultyCycle[index % CONFIG.BOTS.difficultyCycle.length],
      });
      index += 1;
    }
    return roster;
  }

  // Mulai langsung: Game host menyambung ke snapshot berikutnya, dan
    // countdown 5 detik memberi waktu memuat scene.
  prepareRace() {
    if (this.racing) return { ok: false, message: 'Balapan sudah berjalan.' };

    const humans = [...this.players.values()];
    if (humans.length === 0) return { ok: false, message: 'Room kosong.' };
    if (humans.some((player) => !player.ready)) {
      return { ok: false, message: 'Tunggu semua pemain menekan Siap.' };
    }

    const roster = this.#buildRoster(humans);
    const bus = new EventBus();
    this.bus = bus;

    const transport = {
      broadcast: (event, payload) => {
        bus.emit(event, payload);
        for (const connection of this.connections.values()) {
          if (!connection.open || connection.peer === this.hostId) continue;
          try {
            connection.send({ event, payload });
          } catch {
            // ignore
          }
        }
      },
      sendTo: (playerId, event, payload) => {
        if (playerId === this.hostId) bus.emit(event, payload);
        else this.#sendTo(playerId, { event, payload });
      },
    };

    const network = {
      id: this.hostId,
      connected: true,
      serverUrl: null,
      on: (event, handler) => bus.on(event, handler),
      emit: (event, payload) => {
        if (event === 'player:input') this.loop?.handleInput(this.hostId, payload);
        else if (event === 'quiz:answer') this.loop?.handleQuizAnswer(this.hostId, payload);
        else if (event === 'item:use') this.loop?.handleItemUse(this.hostId);
      },
      disconnect: () => {},
    };

    this.loop = new GameLoop({
      players: humans,
      broadcast: transport.broadcast,
      sendTo: transport.sendTo,
      onFinished: () => {
        this.racing = false;
        this.loop = null;
      },
    });
    this.racing = true;

    // Guests butuh daftar pemain dan countdown sebelum Game mereka dibuat.
    for (const connection of this.connections.values()) {
      if (!connection.open || connection.peer === this.hostId) continue;
      try {
        connection.send({
          event: 'race:start',
          payload: {
            grid: roster,
            countdown: CONFIG.MULTIPLAYER.countdownSeconds,
          },
        });
      } catch {
        // ignore
      }
    }

    // Mulai langsung: Game host menyambung ke snapshot berikutnya, dan
    // countdown 5 detik memberi waktu memuat scene.
    this.loop.start();
    return {
      ok: true,
      network,
      roster,
      countdown: CONFIG.MULTIPLAYER.countdownSeconds,
      begin: () => {
        if (!this.loop?.interval) this.loop.start();
      },
    };
  }

  cancelRace() {
    if (!this.racing) return;
    this.racing = false;
    this.loop?.stop();
    this.loop = null;
  }

  leave() {
    this.closed = true;
    this.racing = false;
    this.loop?.stop();
    this.loop = null;
    this.bus.clear();

    for (const connection of this.connections.values()) {
      try {
        connection.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    this.players.clear();

    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }
}

export class LanClient {
  constructor(code, name, vehicle, callbacks = {}) {
    this.code = String(code).trim().toUpperCase();
    this.hostName = sanitizeName(name);
    this.vehicle = normalizeVehicle(vehicle);
    this.callbacks = callbacks;
    this.peer = null;
    this.conn = null;
    this.room = null;
    this.handlers = new Map();
    this.joined = false;
    this.failed = false;
    this.closed = false;
    this.timer = null;
    this.resolveJoined = null;
    this.rejectJoined = null;
  }

  async start() {
    this.peer = await new Promise((resolve, reject) => {
      const peer = new Peer();
      const timer = setTimeout(() => {
        reject(Object.assign(new Error('Timeout menyambung ke server sinyal.'), {
          type: 'timeout',
        }));
      }, PEER_TIMEOUT_MS);

      peer.once('open', () => {
        clearTimeout(timer);
        resolve(peer);
      });
      peer.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });

    this.peer.on('error', (error) => {
      if (this.closed) return;
      if (error?.type === 'unavailable-peer') {
        this.#fail(new Error('Kode room tidak ditemukan. Pastikan host masih membuka room.'));
      } else {
        this.#fail(new Error(describePeerError(error)));
      }
    });

    this.conn = this.peer.connect(this.code, { reliable: true });
    this.conn.on('open', () => {
      this.conn.send({ type: 'join', name: this.hostName, vehicle: this.vehicle });
      this.timer = setTimeout(() => {
        this.#fail(new Error('Konfirmasi room terlambat. Coba lagi.'));
      }, JOIN_TIMEOUT_MS);
    });
    this.conn.on('data', (data) => this.#onData(data));
    this.conn.on('close', () => {
      clearTimeout(this.timer);
      if (this.joined && !this.closed) {
        // Beri tahu Game (kalau sedang balapan) agar kembali ke menu,
        // bukan menggantung di HUD tanpa koneksi.
        for (const handler of this.handlers.get('disconnect') ?? []) handler();
        this.callbacks.onClose?.('Koneksi ke host terputus.');
      } else {
        this.#fail(new Error('Koneksi ke host terputus.'));
      }
    });
    this.conn.on('error', () => {
      if (this.joined && !this.closed) {
        for (const handler of this.handlers.get('disconnect') ?? []) handler();
        this.callbacks.onClose?.('Koneksi ke host terputus.');
      } else {
        this.#fail(new Error('Koneksi ke host gagal.'));
      }
    });

    return new Promise((resolve, reject) => {
      this.resolveJoined = resolve;
      this.rejectJoined = reject;
    });
  }

  #fail(error) {
    if (this.closed) return;
    if (!this.joined) {
      this.failed = true;
      clearTimeout(this.timer);
      this.callbacks.onError?.(error.message);
      this.rejectJoined?.(error);
      return;
    }
    this.callbacks.onError?.(error.message);
  }

  #onData(data) {
    if (!data || typeof data !== 'object') return;

    if (data.event) {
      if (data.event === 'race:start') {
        this.callbacks.onRaceStart?.({
          grid: data.payload?.grid ?? [],
          countdown: data.payload?.countdown ?? CONFIG.MULTIPLAYER.countdownSeconds,
        });
        return;
      }
      for (const handler of this.handlers.get(data.event) ?? []) {
        try {
          handler(data.payload);
        } catch (error) {
          console.error('[lan] handler pesan gagal:', error);
        }
      }
      return;
    }

    switch (data.type) {
      case 'joined':
      case 'room':
        this.room = {
          code: data.code,
          hostId: data.hostId,
          players: data.players ?? [],
          you: data.you ?? this.peer?.id,
        };
        this.joined = true;
        clearTimeout(this.timer);
        this.callbacks.onRoom?.(this.room);
        this.resolveJoined?.(this.room);
        break;
      case 'error':
        this.callbacks.onError?.(data.message ?? 'Terjadi kesalahan multiplayer LAN.');
        break;
      default:
        break;
    }
  }

  network() {
    return {
      id: this.peer?.id ?? this.code,
      get connected() {
        return this.conn?.open === true;
      },
      serverUrl: null,
      on: (event, handler) => {
        if (!this.handlers.has(event)) this.handlers.set(event, new Set());
        this.handlers.get(event).add(handler);
        return () => this.handlers.get(event)?.delete(handler);
      },
      emit: (event, payload) => {
        if (this.conn?.open) this.conn.send({ event, payload });
      },
      disconnect: () => this.disconnect(),
    };
  }

  sendRaw(message) {
    if (this.conn?.open) this.conn.send(message);
  }

  disconnect() {
    this.closed = true;
    clearTimeout(this.timer);
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.handlers.clear();
    this.conn = null;
    this.peer = null;
  }
}