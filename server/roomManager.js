// Manajemen room multiplayer: buat/gabung, lobby, ready, start, leave, disconnect.
import { CONFIG } from '../client/src/config.js';
import { GameLoop } from './gameLoop.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function sanitizeName(name) {
  const maxLength = CONFIG.MULTIPLAYER.maxNameLength;
  if (typeof name !== 'string') return 'Pemain';
  const clean = name.replace(/[<>&"']/g, '').trim().slice(0, maxLength);
  return clean || 'Pemain';
}

function normalizeVehicle(vehicle) {
  return CONFIG.VEHICLES.some((entry) => entry.id === vehicle) ? vehicle : 'sedan';
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketRoom = new Map();
    this.loops = new Map();
  }

  handleConnection(socket) {
    socket.on('room:create', (payload, ack) => this.#createRoom(socket, payload, ack));
    socket.on('room:join', (payload, ack) => this.#joinRoom(socket, payload, ack));
    socket.on('room:leave', () => this.#leave(socket));
    socket.on('room:setVehicle', (payload) => this.#setVehicle(socket, payload));
    socket.on('room:ready', (payload) => this.#setReady(socket, payload));
    socket.on('room:start', (payload) => this.#start(socket, payload));

    socket.on('player:input', (payload) =>
      this.#withLoop(socket, (loop) => loop.handleInput(socket.id, payload))
    );
    socket.on('quiz:answer', (payload) =>
      this.#withLoop(socket, (loop) => loop.handleQuizAnswer(socket.id, payload))
    );
    socket.on('item:use', () =>
      this.#withLoop(socket, (loop) => loop.handleItemUse(socket.id))
    );

    socket.on('disconnect', () => this.#disconnect(socket));
  }

  #makePlayer(id, payload) {
    return {
      id,
      name: sanitizeName(payload?.name),
      vehicle: normalizeVehicle(payload?.vehicle),
      ready: false,
      input: { throttle: 0, steer: 0, drift: false, useItem: false },
      lastSeq: -1,
      lastInputAt: 0,
    };
  }

  #getRoom(socket) {
    const code = this.socketRoom.get(socket.id);
    return code ? this.rooms.get(code) : null;
  }

  #generateCode() {
    const length = CONFIG.MULTIPLAYER.roomCodeLength;
    let code;
    do {
      code = '';
      for (let i = 0; i < length; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
    } while (this.rooms.has(code));
    return code;
  }

  #createRoom(socket, payload, ack) {
    this.#leave(socket);
    const code = this.#generateCode();
    const room = {
      code,
      hostId: socket.id,
      players: new Map(),
      state: 'lobby',
      loop: null,
    };
    room.players.set(socket.id, this.#makePlayer(socket.id, payload));
    this.rooms.set(code, room);
    this.socketRoom.set(socket.id, code);
    socket.join(code);
    ack?.({ ok: true, code });
    this.#broadcastState(room);
  }

  #joinRoom(socket, payload, ack) {
    const code = String(payload?.code ?? '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return ack?.({ ok: false, error: 'Room tidak ditemukan.' });
    if (room.state !== 'lobby') return ack?.({ ok: false, error: 'Balapan sedang berjalan.' });
    if (room.players.size >= CONFIG.MAX_PLAYERS) {
      return ack?.({ ok: false, error: 'Room penuh.' });
    }

    this.#leave(socket);
    room.players.set(socket.id, this.#makePlayer(socket.id, payload));
    this.socketRoom.set(socket.id, code);
    socket.join(code);
    ack?.({ ok: true, code });
    this.#broadcastState(room);
  }

  #setVehicle(socket, payload) {
    const room = this.#getRoom(socket);
    const player = room?.players.get(socket.id);
    if (!room || !player) return;
    player.vehicle = normalizeVehicle(payload?.vehicle);
    this.#broadcastState(room);
  }

  #setReady(socket, payload) {
    const room = this.#getRoom(socket);
    const player = room?.players.get(socket.id);
    if (!room || !player) return;
    player.ready = Boolean(payload?.ready);
    this.#broadcastState(room);
  }

  #start(socket) {
    const room = this.#getRoom(socket);
    if (!room || room.hostId !== socket.id || room.state !== 'lobby') return;
    const players = [...room.players.values()];
    if (players.length === 0) return;
    if (players.some((player) => player.id !== room.hostId && !player.ready)) return;

    room.state = 'racing';
    const loop = new GameLoop({
      io: this.io,
      room,
      onFinished: () => this.#onLoopFinished(room),
    });
    room.loop = loop;
    this.loops.set(room.code, loop);
    loop.start();
  }

  #onLoopFinished(room) {
    this.loops.delete(room.code);
    room.loop = null;
    room.state = 'lobby';
    for (const player of room.players.values()) player.ready = false;
    this.#broadcastState(room);
  }

  #leave(socket) {
    const code = this.socketRoom.get(socket.id);
    if (!code) return;
    this.socketRoom.delete(socket.id);
    socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) return;

    room.players.delete(socket.id);
    if (room.hostId === socket.id) {
      room.hostId = room.players.values().next().value?.id ?? null;
    }

    if (room.players.size === 0) {
      room.loop?.dispose();
      this.loops.delete(code);
      this.rooms.delete(code);
      return;
    }
    this.#broadcastState(room);
  }

  #disconnect(socket) {
    const code = this.socketRoom.get(socket.id);
    const room = code ? this.rooms.get(code) : null;
    // Kendaraan pemain yang keluar digantikan bot agar balapan tetap jalan.
    if (room?.loop) room.loop.convertToBot(socket.id);
    this.#leave(socket);
  }

  #broadcastState(room) {
    this.io.to(room.code).emit('room:state', {
      code: room.code,
      hostId: room.hostId,
      status: room.state,
      maxPlayers: CONFIG.MAX_PLAYERS,
      players: [...room.players.values()].map((player) => ({
        id: player.id,
        name: player.name,
        vehicle: player.vehicle,
        ready: player.ready,
        isBot: false,
      })),
    });
  }

  #withLoop(socket, action) {
    const code = this.socketRoom.get(socket.id);
    const loop = code ? this.loops.get(code) : null;
    if (!loop) return;
    try {
      action(loop);
    } catch (error) {
      console.error('[room] aksi gagal:', error);
    }
  }
}
