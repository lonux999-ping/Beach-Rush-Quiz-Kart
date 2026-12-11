# 📈 Progress – Beach Rush Quiz Kart

> **Catatan arsitektur (Desember 2026):** server Express/Socket.io lama
> dihapus. Multiplayer sekarang berjalan penuh di browser: host menjadi
> otoritatif dan menghubungi teman via WebRTC (PeerJS untuk signaling) pada
> jaringan WiFi yang sama. Aplikasi hasil build statis dan dapat di-deploy
> ke GitHub Pages. Lihat `README.md` untuk cara pakai/deploy.

> Sumber kebenaran: `README.md`. File ini di-update di akhir setiap fase.

## Status Fase

- [x] **Fase 0 – Setup**
- [x] **Fase 1 – Dunia 3D**
- [x] **Fase 2 – Kendaraan**
- [x] **Fase 3 – Balapan Singleplayer**
- [x] **Fase 4 – Quiz & Item**
- [x] **Fase 5 – Multiplayer**
- [x] **Fase 6 – Polish**
- [ ] Fase 6 – Polish

---

## Fase 0 – Setup (SELESAI)

- [x] `package.json`, dependensi: `express`, `socket.io`, `three`, `vite`
- [x] Script `npm run dev` (server + client bersamaan) dan `npm start`
- [x] Struktur folder mengikuti README §3
- [x] `server/index.js`: bootstrap Express + Socket.io, health check `/api/health`
- [x] `vite.config.js`: root `client/`, build ke `dist/`, proxy `/socket.io` (siap Fase 5)
- [x] `docs/PROGRESS.md`

## Fase 1 – Dunia 3D (SELESAI)

- [x] Renderer, kamera chase, game loop, resize (`core/Game.js`)
- [x] Terrain pasir + laut + langit + pencahayaan
  - Terrain heightmap noise + vertex color + perataan koridor trek
  - Laut shader (gelombang, gradasi tosca→biru, busa pantai berbasis kedalaman)
  - Langit gradien + matahari, kabut, awan low-poly
- [x] Trek spline loop ±1.4 km + marka + dekorasi
  - Ribbon trek dari `CatmullRomCurve3` (closed), zona permukaan, garis tepi, garis start
  - Pohon kelapa & batu karang (InstancedMesh), semak
  - Gawang start, bendera trek, payung pantai, kapal terdampar, lengkung batu
- [x] Placeholder `DebugKart` untuk mengetes kamera chase & trek di Fase 1
- [x] **Verifikasi visual + FPS** via browser bawaan OpenCode: **60 FPS**, 57 draw call, ±197k triangle, tanpa error console. Target laptop menengah tetap perlu dicek pengguna.

---

## Fase 2 – Kendaraan (SELESAI)

- [x] 3 model prosedural dengan detail sesuai README §4.1
  - **Motor** (`vehicles/Motorcycle.js`): bodi ramping, tangki, jok, 2 roda besar + velg, setang, knalpot, lampu menyala, pengendara berhelm yang ikut miring saat belok.
  - **Sedan** (`vehicles/Sedan.js`): bodi 2 bagian, kaca gelap transparan, 4 roda bervelg, lampu depan/belakang, spoiler, bumper, spion, warna metalik.
  - **Jeep** (`vehicles/Jeep.js`): bodi kotak, ban offroad bergerigi, bumper baja + bull bar, roll bar, ban serep, kaca depan tegak, lampu bulat, suspensi bergerak naik-turun.
  - Semua: pivot di tengah bawah, depan = `-Z`, ada pengemudi, lampu emissive, bayangan blob.
- [x] Layar pilih kendaraan dengan preview 3D berputar (`ui/VehicleSelect.js`) + kartu stat.
- [x] Fisika arcade (`vehicles/VehiclePhysics.js`) + perbedaan stat + efek permukaan pasir.
- [x] `VehicleFactory.js` menyatukan model + fisika; `DebugKart` placeholder Fase 1 dihapus.

### Hasil verifikasi (browser bawaan OpenCode, 60 FPS)

| Kendaraan | Top speed | Akselerasi | Steer rate | Top speed di pasir lepas |
|---|---|---|---|---|
| Motor | 40 | 26 | 1.91 | 76% |
| Sedan | 38 | 22 | 1.73 | 72% |
| Jeep | 34 | 24 | 1.55 | 96% |

- Motor miring saat belok/drift (lean ±0.43 rad), slip drift dibatasi.
- Jeep: 4 roda suspensi bergerak terpisah + body bob.
- Sedan: roda depan menoleh, body roll halus.
- Tidak ada error console; tab preview berputar untuk ketiga model.

---

## Fase 3 – Balapan Singleplayer (SELESAI)

- [x] Checkpoint berurutan, lap, posisi, finish, countdown 3-2-1-GO (`gameplay/RaceManager.js`)
- [x] Bot waypoint sampai 7 lawan (`gameplay/BotController.js`)
  - Pure-pursuit di atas `waypoints[]`, look-ahead mengikuti kecepatan
  - Racing line offset dari waypoint, rubber-banding ±8%, separation dari kendaraan depan
  - 3 tingkat kesulitan (`easy/normal/hard`) mempengaruhi kecepatan target & steering
- [x] HUD lengkap + minimap (`ui/HUD.js`): lap, posisi, timer, speedometer, minimap, item slot (placeholder)
- [x] Layar hasil (`ui/Results.js`) + tombol Main Lagi / Ganti Kendaraan
- [x] Optimasi draw call kendaraan: merge mesh statis per material (`mergeDirectMeshes`), 8 kendaraan tetap ±253 draw call

### Hasil verifikasi (browser bawaan OpenCode)

- Countdown `3 → 2 → 1 → GO!`, input gas diabaikan selama countdown.
- 7 bot bergerak (17–21 unit dalam 1.5 detik), posisi pemain ter-update.
- Finis 3 lap memicu layar hasil (8 baris klasemen, baris pemain di-highlight).
- "Main Lagi" membuat instance Game baru; "Ganti Kendaraan" kembali ke layar pilih.
- 60 FPS, ±253 draw call, ±216k triangle, tanpa error console.

---

## Fase 4 – Quiz & Item (SELESAI)

- [x] Quiz Box 3D + respawn 8 detik (`gameplay/QuizBox.js`)
  - 6 box ditempatkan otomatis di bagian trek paling lurus per irisan, menghindari garis finish
  - Kotak melayang berputar + ring, ambil sekali lalu respawn
- [x] Panel quiz 10 detik, 65 soal fun fact bahasa Indonesia (`ui/QuizPanel.js`, `server/data/questions.json`)
  - Progress bar hijau → kuning → merah, keyboard `1–4` atau tap pilihan
  - Tidak ada soal berulang dalam satu balapan, `answerIndex` tidak dikirim ke panel
- [x] Kendaraan berhenti: rem otomatis halus + mode ghost semi-transparan, input diabaikan
  - State machine `DRIVING → QUIZ_FROZEN → (DRIVING | STUNNED) → DRIVING` di `VehiclePhysics`
- [x] Benar → Boost/Rocket acak; salah/waktu habis → stun 5 detik + immunity 1.5 detik setelahnya
- [x] Rocket homing + spin-out + efek visual (`gameplay/ItemSystem.js`)
  - Boost: kecepatan maks +40%, api di belakang kendaraan, FOV melebar
  - Rocket: target lawan terdekat di depan, berbelok terbatas, hancur setelah 6 detik / kena bukit, ledakan
- [x] Bot ikut berhenti saat quiz, menjawab dengan delay 3–8 detik dan akurasi 55–75%

### Hasil verifikasi (browser bawaan OpenCode, 60 FPS)

- Ambil box → panel tampil, state `QUIZ_FROZEN`, ghost aktif, kecepatan 2 → 0 dalam 0.7 detik.
- Jawab benar lewat tombol `1–4` → kembali `DRIVING`, item masuk slot HUD.
- Jawab salah → `STUNNED` ±4.7 detik sisa, ghost tetap; setelah stun selesai → `DRIVING` + immunity.
- Waktu habis → dianggap salah (stun).
- Boost → FOV 62 → 69.9, api terlihat, item terpakai.
- Rocket → menghancurkan target bot, bot `STUNNED` + berputar.
- Quiz kedua diabaikan saat quiz aktif; box respawn setelah 8 detik; bot ikut quiz dan berhenti.

---

## Fase 5 – Multiplayer (SELESAI)

- [x] Lobby/room code, ready, host start (`server/roomManager.js`, `client/src/ui/Lobby.js`)
- [x] Snapshot server 20 Hz + interpolasi pemain lain (`state:snapshot`, buffer 120 ms)
- [x] Prediksi lokal ringan + rekonsiliasi halus dari snapshot
- [x] Quiz, item, stun, ranking otoritatif server (`server/quizService.js`, `server/itemService.js`, `server/gameLoop.js`)
- [x] Bot mengisi slot kosong (`server/botManager.js`); pemain disconnect → bot
- [x] Event sesuai README §7.2 (+ `room:leave` untuk keluar lobby, sudah dicatat di README)
- [x] Server memakai logika trek/fisika/race yang sama secara headless (Track & Terrain tanpa render)

### Hasil verifikasi

- Dua tab browser: buat room, gabung dengan kode, pemain B siap, host memulai.
- Kedua client menerima roster 8 pemain (2 manusia + 6 bot), snapshot mengalir, countdown → racing.
- Prediksi lokal 21.4 vs kecepatan server 20.7 unit/detik; remote berinterpolasi (buffer aktif, model tepat mengikuti state).
- Tab B disconnect saat balapan → server mengubahnya jadi bot: kendaraan bergerak 29.5 unit dalam 1.2 detik, snapshot `name: "Pemain B (bot)", isBot: true`.
- Tes integrasi server (Node): `answerIndex` tidak pernah dikirim ke client, jawaban benar → item, salah → stun 5 detik, rocket → target spin-out, disconnect → BotController terpasang.
- 60 FPS saat tab aktif, tanpa error console.

---

## Fase 6 – Polish (SELESAI)

- [x] Partikel prosedural (`gameplay/ParticleSystem.js`): debu pasir, percikan air, boost - satu draw call.
- [x] SFX & musik prosedural (`core/Audio.js`): mesin mengikuti kecepatan, countdown, quiz benar/salah, boost, rocket, hit, finis, musik latar ringan; tombol 🔊 di HUD + tombol `M`.
- [x] Animasi UI: layar hasil pop-in + baris klasemen stagger.
- [x] Kontrol sentuh (gas/rem/belok/drift/item) di `Input.js`, tampil otomatis di perangkat sentuh.
- [x] Optimasi: merge mesh kendaraan (253 draw call untuk 8 kendaraan), partikel 1 draw call, pixel ratio dibatasi, frustum culling.
- [x] Bugfix: sampling kemiringan tanah, konversi warna shader, nama remote saat pemain jadi bot, dispose resource antar sesi.

### Definition of Done (README §13)

- [x] `npm install && npm run dev` menjalankan game (di mesin ini Node via fnm perlu `fnm env`/terminal baru).
- [x] Solo vs bot dan multiplayer 2 browser terverifikasi.
- [x] 3 kendaraan detail & berbeda karakter (top speed / grip pasir / handling).
- [x] Map pantai menarik; 60 FPS di mesin pengembangan (target laptop menengah tetap perlu dicek pengguna).
- [x] Quiz 10 detik, kendaraan berhenti saat menjawab, benar → Boost/Rocket, salah → stun 5 detik.
- [x] Server memvalidasi quiz & item (tes integrasi Node lolos).
- [x] README akurat: struktur folder, event `room:leave`, dan checklist DoD.

---

## Asumsi

1. Root proyek adalah folder ini (bukan subfolder `beach-rush-quiz-kart/`).
2. `DebugKart` placeholder Fase 1 sudah dihapus dan diganti model kendaraan asli (`VehicleFactory`).
3. Dua file utilitas tambahan: `core/MathUtils.js` (noise/random/math) dan `core/GeometryUtils.js` (pewarnaan vertex + dispose). Struktur README §3 sudah diperbarui.
4. Ramp lompat & jalur pintas offroad belum dibuat fisikanya; akan masuk saat sistem balapan (Fase 3) karena butuh fisika lompat.
5. Bot/multiplayer belum ada di fase ini; `server/index.js` baru kerangka koneksi.
6. Stat kendaraan dipetakan ke angka fisik lewat `VEHICLE_PHYSICS` di `config.js` (bukan magic number).
7. Pemain mulai dari slot grid terakhir (ke-8) agar ada tantangan menyalip; bisa diubah di `Game.js` (`startGrid[MAX_PLAYERS - 1]`).
8. Bank soal ada di `server/data/questions.json` (sumber kebenaran) dan di-import client untuk mode singleplayer. Di Fase 5 validasi jawaban pindah ke server.
9. Item dan quiz pada bot memakai aturan yang sama (berhenti saat quiz); bot memakai item secara sederhana.
10. Server meng-import modul logika dari `client/src` (Track/Terrain headless, VehiclePhysics, RaceManager, BotController) supaya aturan tidak diduplikasi.
11. Balapan multiplayer berakhir saat semua manusia finis atau 20 detik setelah manusia pertama finis.
12. Setelah hasil multiplayer, tombol "Kembali ke Menu" memutus koneksi room (belum ada rejoin/spectate ke room yang sama).
13. Audio diverifikasi secara struktural (AudioContext berjalan di browser tes, mute berfungsi); kualitas suara perlu didengarkan langsung.
14. Quiz Box: 3 baris × 4 kotak melintang; satu kotak hanya memberi hadiah sekali ke kendaraan yang sama, plus jeda 3 detik setelah quiz (permintaan desain).
15. Batas trek aktif: kendaraan dipantulkan kembali ke jalur dengan kecepatan berkurang 30% (README §4.3), bukan dibiarkan bebas ke bukit pasir.
16. Stik (Gamepad API, standard mapping) didukung untuk berkendara; quiz tetap lewat keyboard/tombol layar.

## Cara Menjalankan & Tes (Fase 0–6)

```bash
npm install
npm run dev
```

Buka `http://localhost:5173` di browser. Menu awal: **Main Sendiri** atau **Multiplayer**.

Kontrol: `W/S` gas/rem · `A/D` belok · `Shift` drift · `Space` item · `1–4` jawab quiz · `M` mute · tombol sentuh tampil di perangkat mobile.

Multiplayer:
1. Buka dua tab/browser.
2. Tab 1: Multiplayer → isi nama → Buat Room Baru → salin kode room.
3. Tab 2: Multiplayer → isi nama + kode → Gabung → tekan Siap.
4. Host menekan Mulai Balapan; slot kosong otomatis diisi bot.

Tes yang bisa dilakukan:
1. Menu → pilih kendaraan (preview 3D berputar, kartu stat) → countdown → balapan lawan 7 bot.
2. HUD: lap, posisi, timer, speedometer, minimap, item slot.
3. Lewati Quiz Box → kendaraan berhenti (rem otomatis) & semi-transparan; jawab benar → item, salah → stun 5 detik.
4. `Space` memakai item: Boost mempercepat + FOV melebar; Rocket mengejar lawan di depan.
5. Finis 3 lap → layar hasil dengan klasemen.
6. Multiplayer 2+ pemain: room code, ready, host start, snapshot sinkron, pemain disconnect digantikan bot.

## Masalah Diketahui

- Tabrakan antar kendaraan & dinding trek belum penuh (bot hanya separation sederhana; ghost mencegah tabrakan saat quiz).
- Multiplayer belum punya reconnection/late join; hasil balapan kembali ke menu, bukan ke lobby yang sama.
- Prediksi lokal multiplayer memakai koreksi halus, bukan rekonsiliasi input penuh.
- Vite memberi peringatan ukuran chunk (±717 kB karena Three.js). Tidak masalah untuk saat ini, bisa di-code-split nanti.
- Verifikasi FPS akurat di mesin pengembangan; perlu dicek di laptop target.

## Langkah Berikutnya

Semua fase README (0–6) selesai. Saran pengembangan lanjutan: tabrakan kendaraan penuh, reconnection/late join multiplayer, lobby setelah balapan, dan uji performa di laptop menengah.




## Catatan multiplayer LAN (menggantikan Fase 5 server)

- `client/src/multiplayer/lan.js`: membuat room/room code, host/guest, koneksi
  WebRTC, dan pesan lobby/ready/start.
- `client/src/multiplayer/gameLoop.js`: loop otoritatif 20 Hz di browser host;
  menerima input dari host/guest, menghitung quiz/item, dan menyebarkan snapshot.
- `client/src/multiplayer/quizService.js` / `itemService.js`: aturan otoritatif
  yang dipindah dari server ke host (tanpa Node).
- `client/src/ui/Lobby.js`: lobby LAN (buat room, gabung kode, siap, mulai).
- `client/src/main.js`: memulai loop host setelah Game host terpasang, dan
  memutus sesi saat keluar.

Yang tetap sama: bank soal di `client/src/data/questions.json`, fisika/kendaraan,
quiz singleplayer, dan tombol hasil. Yang dihapus: folder `server/`, Express,
Socket.io, dan kode server authoritative.
