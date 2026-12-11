# Beach Rush Quiz Kart

Balapan kart 3D di pantai dengan kuis fakta, item boost/rocket, dan mode
multiplayer LAN (jaringan WiFi yang sama). Game berjalan di browser; tanpa
server berbayar.

## Fitur

- 3 kendaraan (Motor, Sedan, Jeep) dengan karakter berbeda.
- 3 lap, checkpoint, posisi, dan layar klasemen.
- Kotak quiz 10 detik: jawab benar dapat boost/rocket, salah atau waktu habis
  menyebabkan stun.
- Rocket mengikuti lawan terdekat, boost mempercepat dan melebarkan kamera.
- 7 bot saat bermain sendiri; slot kosong dalam room LAN diisi bot.
- Multiplayer LAN: host menjadi otoritatif (fisika, quiz, item, posisi), klien
  mengirim input dan menerima snapshot. Koneksi data WebRTC direct LAN.

## Menjalankan lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

- Main Sendiri: pilih kendaraan, lalu balapan melawan 7 bot.
- Multiplayer LAN: gunakan URL yang terbuka di browser **HTTPS** (misalnya
  GitHub Pages) bila ingin dua perangkat. Dengan `http://localhost` cukup
  satu perangkat; koneksi signaling PeerJS cloud butuh secure context/internet.

`npm run build` menghasilkan `dist/` (statis, siap GitHub Pages).
`npm run preview` menjalankan build lokal.

## Multiplayer LAN (dua perangkat di WiFi yang sama)

1. Dua perangkat membuka URL game yang sama (misalnya `https://namarepo.github.io/project/`) dan terhubung ke WiFi yang sama.
2. Perangkat host: **Main di WiFi yang Sama** → isi nama/kendaraan → **Buat Room LAN**.
3. Perangkat teman: **Main di WiFi yang Sama** → isi nama/kendaraan → masukkan kode 6 karakter → **Gabung** → **Siap**.
4. Host: pastikan semua pemain **SIAP**, lalu **Mulai Balapan**.
5. Maksimal 8 pemain (termasuk host); sisa slot diisi bot.

Kode room hanya valid saat room terbuka. Jika host keluar/tutup tab, room
berakhir dan teman akan dikembalikan ke menu dengan pesan koneksi terputus.
Teman tidak bisa bergabung setelah balapan dimulai (late join tidak didukung),
dan tidak ada reconnect setelah putus.

### Syarat dan batasan

- Data race mengalir langsung antar perangkat (WebRTC data channel) saat
  berada di jaringan yang sama; tetapi **signaling** memakai PeerJS cloud
  (`0.peerjs.com`), jadi perangkat butuh internet untuk proses awal join.
- PeerJS cloud tidak menyediakan TURN gratis. Karena itu, sambungan paling
  andal adalah WiFi yang sama/subnet yang sama. Jika dua perangkat berbeda
  VLAN/router atau melewati NAT yang ketat, WebRTC bisa gagal; gunakan satu
  jaringan lokal.
- Host adalah otoritas. Jika tab/host tertutup atau tidur, balapan berakhir;
  pemain lain tidak dapat melanjutkan.
- Permainannya dibangun statis untuk GitHub Pages, sehingga tidak ada server
  Node/API. Semua logika host berjalan di browser host.
- Game 3D; pakai laptop/desktop atau perangkat dengan GPU adekuat. Kontrol
  sentuh tersedia, tetapi HP rendah mungkin lambat.

## Deployment GitHub Pages

1. Push kode ke repository GitHub (branch `main`).
2. Di repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push atau jalankan **Actions → Deploy to GitHub Pages → Run workflow**.
4. Setelah selesai, URL tersedia di **Settings → Pages** dan hasil deployment.

Workflow `.github/workflows/deploy-pages.yml` men build `dist/` dan mengupload
ke GitHub Pages. `dist/` tidak di-commit; build dilakukan di CI.

Repo project page (mis. `https://username.github.io/repo/`) sudah didukung karena
Vite memakai `base: './'`. Pastikan URL yang dibuka teman adalah URL yang sama.

## Kontrol

- `W/S`: gas/rem, `A/D`: belok, `Shift`: drift, `Space`: pakai item.
- `1–4`: jawab quiz (atau tombol layar).
- `M` / tombol 🔊: bunyi.
- Gamepad standard mapping didukung; kontrol sentuh otomatis di perangkat sentuh.

## Struktur utama

- `client/src/core/Game.js`: loop tampilan, input lokal, interpolasi pemain.
- `client/src/multiplayer/lan.js`: PeerJS, room/host/guest, transport.
- `client/src/multiplayer/gameLoop.js`: otoritas host (20 Hz), snapshot, quiz/item.
- `client/src/multiplayer/quizService.js`, `itemService.js`: aturan otoritatif.
- `client/src/data/questions.json`: bank soal (dipakai solo dan host).
- `dist/`: hasil build statis (tidak di-commit).

Catatan: server Express/Socket.io lama dihapus. Multiplayer server tidak lagi
dipakai; GitHub Pages tidak menjalankan server.