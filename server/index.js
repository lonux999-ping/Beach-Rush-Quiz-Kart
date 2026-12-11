// Bootstrap server: Express + Socket.io.
// Fase 1: hanya health check + kerangka koneksi. Room/game loop masuk di Fase 5.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT) || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: true },
});
const roomManager = new RoomManager(io);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, name: 'beach-rush-quiz-kart', time: Date.now() });
});

// Produksi: sajikan hasil build Vite jika sudah ada.
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

io.on('connection', (socket) => {
  console.log(`[socket] terhubung: ${socket.id}`);
  roomManager.handleConnection(socket);
  socket.on('disconnect', (reason) => {
    console.log(`[socket] terputus: ${socket.id} (${reason})`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[server] berjalan di http://localhost:${PORT}`);
});

function shutdown() {
  io.close();
  httpServer.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
