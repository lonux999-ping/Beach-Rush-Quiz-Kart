// Menjalankan server (Express + Socket.io) dan client (Vite) bersamaan.
import { spawn } from 'node:child_process';

const scripts = ['dev:server', 'dev:client'];
const children = scripts.map((script) =>
  spawn('npm', ['run', script], { stdio: 'inherit', shell: true })
);

let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(code);
}

for (const child of children) {
  child.on('exit', (code) => shutdown(code ?? 0));
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
