// Wrapper socket.io client: koneksi, listener, dan request dengan ack.
import { io } from 'socket.io-client';

// Alamat server multiplayer: bisa dari ?server=... atau VITE_SERVER_URL saat build.
function resolveServerUrl() {
  if (typeof window === 'undefined') return undefined;
  const fromQuery = new URLSearchParams(window.location.search).get('server');
  if (fromQuery) return fromQuery;
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  return fromEnv || undefined;
}

export class Network {
  constructor() {
    this.serverUrl = resolveServerUrl() ?? null;
    this.socket = io(this.serverUrl ?? undefined);
    this._handlers = new Map();
  }

  get id() {
    return this.socket.id;
  }

  get connected() {
    return this.socket.connected;
  }

  on(event, handler) {
    this.socket.on(event, handler);
    if (!this._handlers.has(event)) this._handlers.set(event, new Set());
    this._handlers.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    this.socket.off(event, handler);
    this._handlers.get(event)?.delete(handler);
  }

  offAll() {
    for (const [event, handlers] of this._handlers) {
      for (const handler of handlers) this.socket.off(event, handler);
    }
    this._handlers.clear();
  }

  emit(event, payload) {
    this.socket.emit(event, payload);
  }

  // Kirim event dan tunggu ack dari server.
  request(event, payload) {
    return new Promise((resolve) => {
      this.socket.timeout(5000).emit(event, payload, (error, response) => {
        if (error) resolve({ ok: false, error: 'Server tidak merespons.' });
        else resolve(response ?? { ok: false, error: 'Respons kosong.' });
      });
    });
  }

  disconnect() {
    this.offAll();
    this.socket.disconnect();
  }
}
