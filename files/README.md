# 🏝️ Beach Rush Quiz Kart

Game balapan 3D multiplayer ala Mario Kart di **pantai off-road**, dengan twist **quiz fun fact**.
Dokumen ini adalah **sumber kebenaran (source of truth)** untuk semua AI/developer yang mengerjakan proyek ini.
**Baca seluruh dokumen sebelum menulis kode. Jangan mengubah aturan game tanpa persetujuan pemilik proyek.**

---

## 1. Ringkasan Konsep

| Item | Keputusan |
|---|---|
| Genre | Arcade kart racing + quiz |
| Mode | Singleplayer vs Bot, Multiplayer online (Socket.io), campuran player + bot |
| Pemain per room | 2–8 (slot kosong diisi bot) |
| Map | Beach Off-Road (1 map dulu, dirancang agar mudah menambah map) |
| Kendaraan | Motor, Sedan, Jeep |
| Lap | 3 lap (konfigurasi) |
| Kamera | Third-person chase camera |

### Mekanik Inti: Quiz Box
1. Di trek ada **beberapa baris 4 Quiz Box berjajar melintang** di bagian lurus (kotak melayang bertanda `?`).
2. Kendaraan melewati Quiz Box → muncul **panel quiz** berisi 1 pertanyaan fun fact + 4 pilihan.
3. Pemain punya waktu **10 detik** untuk menjawab (tombol `1/2/3/4`). Selama menjawab, kendaraan **BERHENTI dan tidak bisa digerakkan** (gas, rem, belok, drift, dan item diabaikan). Pemain lain tetap balapan, jadi waktu menjawab adalah "harga" dari quiz.
4. Hasil:
   - ✅ **Benar** → kendaraan **langsung bisa jalan lagi** + dapat 1 skill acak: **Boost** atau **Rocket Launcher**.
   - ❌ **Salah** → kendaraan **stun 5 detik tambahan** (tidak bisa gerak/belok) setelah jawaban dikirim.
   - ⏱️ **Waktu habis** → dianggap salah (stun 5 detik).
   - Menjawab lebih cepat = berhenti lebih sebentar. Pemain **tidak perlu menunggu 10 detik penuh** jika sudah menjawab.
5. Quiz Box yang sudah diambil hilang lalu **respawn 8 detik** kemudian. Setiap kendaraan hanya bisa mengambil hadiah dari kotak yang sama **satu kali per balapan**, dan ada jeda 3 detik setelah quiz selesai sebelum bisa mengambil kotak lagi.
6. Hanya boleh punya **1 skill** di slot. Ambil Quiz Box saat slot terisi → tetap boleh quiz, tapi hadiah menggantikan skill lama.

### Skill
| Skill | Efek |
|---|---|
| **Boost** | Kecepatan maks +40% selama 3 detik, efek api/partikel + FOV melebar |
| **Rocket Launcher** | Menembak roket **homing ringan** ke lawan terdekat di depan. Kena → lawan *spin-out* 2 detik. Roket hancur jika menabrak dinding atau setelah 6 detik |

> Lawan yang sedang stun/spin-out mendapat **kekebalan 1.5 detik** setelahnya agar tidak kena chain.

---

## 2. Tech Stack (WAJIB)

- **Frontend:** HTML5, CSS3, JavaScript ES Modules (tanpa framework UI), **Three.js**
- **Backend:** Node.js + Express + **Socket.io**
- **Build tool:** Vite (frontend) — boleh diganti ES module + import map jika ingin tanpa build
- **Aset:** **SEMUA model dibuat secara prosedural dengan kode Three.js** (tanpa file .glb eksternal), supaya proyek bisa langsung jalan tanpa download aset. Struktur harus memungkinkan mengganti dengan model .glb di masa depan.
- **Audio:** Web Audio API (SFX sederhana prosedural) – opsional di fase akhir

---

## 3. Struktur Folder

```
beach-rush-quiz-kart/
├── README.md
├── package.json
├── vite.config.js            # Konfigurasi Vite (root client/, build ke dist/)
├── .gitignore
├── scripts/
│   └── dev.js                # Jalankan server + client bersamaan (npm run dev)
├── server/
│   ├── index.js              # Express + Socket.io bootstrap
│   ├── roomManager.js        # Buat/join room, lobby, start race
│   ├── gameLoop.js           # Tick server (20–30 Hz), state authoritative
│   ├── quizService.js        # Ambil soal acak, validasi jawaban, timer 10 dtk
│   ├── itemService.js        # Efek boost, rocket, stun (otoritatif)
│   ├── botManager.js         # Bot untuk slot kosong (logika sisi server)
│   └── data/
│       └── questions.json    # Bank soal fun fact
├── client/
│   ├── index.html
│   ├── style.css
│   └── src/
│       ├── main.js           # Entry point, state machine scene
│       ├── config.js         # Konstanta (lap, waktu quiz, stun, dll)
│       ├── core/
│       │   ├── Game.js       # Loop utama, renderer, resize
│       │   ├── Input.js      # Keyboard + touch
│       │   ├── MathUtils.js  # Noise, RNG deterministik, damping
│       │   ├── GeometryUtils.js # Helper pewarnaan vertex/merge
│       │   ├── Network.js    # Wrapper socket.io client
│       │   └── Audio.js
│       ├── world/
│       │   ├── Track.js      # Spline trek, checkpoint, waypoint
│       │   ├── Terrain.js    # Pasir, heightmap, off-road zone
│       │   ├── Water.js      # Laut + ombak (shader sederhana)
│       │   ├── Environment.js# Langit, matahari, kabut, pohon kelapa, batu
│       │   └── Props.js      # Kapal, payung, ramp, gawang start
│       ├── vehicles/
│       │   ├── VehicleFactory.js
│       │   ├── Motorcycle.js
│       │   ├── Sedan.js
│       │   ├── Jeep.js
│       │   └── VehiclePhysics.js
│       ├── gameplay/
│       │   ├── RaceManager.js   # Lap, posisi, finish
│       │   ├── QuizBox.js
│       │   ├── ItemSystem.js    # Boost & Rocket
│       │   ├── ParticleSystem.js # Debu, percikan air, boost
│       │   └── BotController.js # Bot mode offline
│       └── ui/
│           ├── HUD.js           # Speedometer, lap, posisi, item slot
│           ├── QuizPanel.js     # Panel quiz + timer bar 10 dtk
│           ├── Lobby.js
│           ├── VehicleSelect.js # Preview 3D kendaraan berputar
│           └── Results.js
└── docs/
    └── PROGRESS.md           # Checklist yang di-update tiap fase
```

---

## 4. Spesifikasi Kendaraan

Semua kendaraan dibuat **low-poly stylized** (gaya kartun cerah ala kart racer), memakai kombinasi `BoxGeometry`, `CylinderGeometry`, `ExtrudeGeometry`, `LatheGeometry`, dan `MeshStandardMaterial` dengan warna cerah + outline tipis (opsional, via inverted hull). Setiap kendaraan harus punya: bodi, roda berputar, lampu, bayangan blob, dan karakter pengemudi sederhana (kepala + badan low-poly + helm/topi).

### 4.1 Detail Model
| Kendaraan | Detail Visual Wajib |
|---|---|
| **Motor** | Bodi ramping, tangki, jok, 2 roda besar dengan ban tebal + velg, setang, knalpot, lampu depan menyala, pengemudi bertopi helm miring saat belok (**lean/miring** mengikuti arah belok) |
| **Sedan** | Bodi 2 bagian (kap + kabin) dengan kaca gelap transparan, 4 roda dengan velg, lampu depan & belakang, spoiler kecil, bumper, spion. Warna metalik |
| **Jeep** | Bodi kotak kekar, ban besar offroad bergerigi, bumper depan baja, roll bar, ban serep di belakang, kaca depan tegak, lampu bulat. Suspensi terlihat naik-turun |

Tiap kendaraan: **pivot di tengah bawah**, arah depan = `-Z`, skala dikalibrasi agar panjang mobil ≈ 4 unit.

### 4.2 Stat (skala 1–10, nilai default)
| | Motor | Sedan | Jeep |
|---|---|---|---|
| Top speed | 9 | 8 | 6 |
| Akselerasi | 8 | 6 | 7 |
| Handling | 9 | 7 | 5 |
| Grip di pasir (off-road) | 4 | 3 | 9 |
| Bobot (ketahanan tabrak) | 2 | 5 | 8 |

Aturan: **di zona pasir lepas/offroad**, Sedan dan Motor melambat signifikan, Jeep hampir tidak terpengaruh. Di jalur pasir padat (jalur ideal), Sedan & Motor unggul. Ini membuat pilihan kendaraan bermakna.

### 4.3 Fisika (arcade, bukan simulasi)
- Model kendaraan = titik dengan heading, velocity, dan drift ringan; **bukan** engine fisika penuh.
- Tinggi kendaraan mengikuti heightmap terrain (raycast/sampling), pitch/roll mengikuti kemiringan tanah.
- Tabrakan: sphere/OBB sederhana antar kendaraan + dinding trek (bounce, kurangi kecepatan 30%).
- Boleh pakai `cannon-es` hanya jika benar-benar dibutuhkan; default: custom arcade physics.

---

## 5. Spesifikasi Map: Beach Off-Road

Tujuan: **terlihat indah dan menarik**, performa tetap 60 FPS di laptop menengah.

### 5.1 Layout
- Trek **loop tertutup** berbentuk spline (`CatmullRomCurve3`, `closed: true`), panjang ±1.2–1.8 km unit-dunia, 8–12 tikungan variatif (hairpin, S-curve, tikungan lebar).
- Lebar trek 14–18 unit, dengan **zona permukaan**:
  - *Pasir padat* (jalur ideal, grip bagus)
  - *Pasir lepas* (melambat kecuali Jeep)
  - *Air dangkal* di tepi pantai (percikan partikel, sedikit melambat)
- 2 **ramp lompat**, 1 **jalur pintas offroad** (berisiko, menguntungkan Jeep), 1 **terowongan batu/lengkung karang**.
- Garis start/finish bergaya gerbang dengan banner, 3 sampai 5 checkpoint tak terlihat.

### 5.2 Visual
- **Langit:** gradien siang hangat (shader sky / `Sky` dari Three examples), matahari, awan low-poly.
- **Laut:** plane besar dengan shader sederhana (gelombang sin, warna gradien tosca→biru, busa di tepi).
- **Terrain:** plane tersegmentasi dengan heightmap (noise), bukit pasir, vertex color pasir (kuning muda → oranye di bukit).
- **Dekorasi:** pohon kelapa (instanced), batu karang, semak, payung pantai, kapal kayu terdampar, tiang bendera, kerang, kepiting kecil animasi (opsional).
- **Pencahayaan:** `DirectionalLight` + bayangan (`PCFSoftShadowMap`, shadow camera mengikuti pemain), `HemisphereLight`, fog ringan.
- **Efek:** debu pasir di belakang roda, percikan air, speed lines saat boost, bayangan kendaraan.
- **Optimasi:** `InstancedMesh` untuk pohon/batu, merge geometri statis, LOD sederhana, batasi draw call < 300.

### 5.3 Data Trek
`Track.js` harus mengekspor: `curve`, `getPointAt(t)`, `getNearestProgress(position)`, `checkpoints[]`, `waypoints[]` (untuk bot), `startGrid[]` (posisi start 8 slot), `surfaceAt(position)` (mengembalikan `hardSand | looseSand | shallowWater | offTrack`).

---

## 6. Sistem Quiz

### 6.1 Format `questions.json`
```json
[
  {
    "id": "q001",
    "question": "Hewan apa yang jantungnya ada tiga?",
    "options": ["Gurita", "Hiu", "Lumba-lumba", "Kuda laut"],
    "answerIndex": 0,
    "category": "hewan",
    "funFact": "Gurita punya 3 jantung dan darahnya berwarna biru!"
  }
]
```
- Minimal **50 soal** bahasa Indonesia, kategori: hewan, sains, antariksa, geografi, sejarah, teknologi, tubuh manusia.
- Pertanyaan singkat (maks 90 karakter), pilihan maks 28 karakter, **faktanya harus akurat**.
- Setelah menjawab, tampilkan `funFact` 2 detik di HUD (tidak menghalangi balapan).

### 6.2 Aturan Teknis
- **Server otoritatif**: server memilih soal, menyimpan `startedAt`, dan menvalidasi jawaban. **Client tidak pernah menerima `answerIndex`** sebelum jawaban dikirim.
- Timer: **10 detik** (`QUIZ_TIME_MS = 10000`). Server menolak jawaban setelah +300 ms toleransi latensi.
- Soal tidak boleh berulang dalam satu race sebelum bank habis.
- Satu pemain hanya boleh punya **satu quiz aktif** pada satu waktu.
- Keyboard: `1–4` untuk jawab. Mobile: tap tombol.
- UI: panel di samping/atas layar, **progress bar 10 detik** berubah hijau→kuning→merah. Kendaraan tetap terlihat di layar (kamera tidak ditutup panel).
- Selama quiz aktif, input gerak pemain **diabaikan oleh server dan client** (lihat 6.4).

### 6.3 Bot dan Quiz
Bot menjawab dengan **akurasi acak 55–75%** (per tingkat kesulitan) dan delay 3–8 detik agar terasa natural. Bot **juga berhenti** selama "menjawab" (mengikuti aturan 6.4), sehingga bot tidak punya keuntungan dibanding pemain.

### 6.4 Aturan Berhenti Saat Quiz (PENTING)
- **Mulai:** saat kendaraan menyentuh Quiz Box, server menandai pemain `quizUntil = now + 10000` dan mengirim `quiz:question`.
- **Selama quiz aktif:**
  - Input `throttle`, `steer`, `drift`, dan `item:use` **diabaikan** (server tetap menerima paket input, tapi tidak memakainya).
  - Kendaraan **mengerem otomatis** sampai berhenti penuh dalam ±0.5 detik (deselerasi halus, bukan teleport/freeze mendadak).
  - Kendaraan berada dalam **mode ghost**: semi-transparan, **tidak bisa menabrak atau ditabrak**, dan **kebal dari rocket**. Tujuannya agar kendaraan yang berhenti tidak memblokir trek atau dijadikan sasaran tidak adil.
  - Pemain tetap bisa menekan `1–4` untuk menjawab. Kamera tetap mengikuti kendaraan.
- **Selesai:**
  - Jawaban benar → `quizUntil` dibatalkan, mode ghost lepas, input aktif lagi **seketika**, skill diberikan.
  - Jawaban salah atau waktu habis → `quizUntil` dibatalkan, `stunUntil = now + 5000`. Mode ghost tetap aktif selama stun, lalu diganti kekebalan 1.5 detik (`HIT_IMMUNITY_MS`) setelah stun berakhir.
- **Edge case:**
  - Satu pemain hanya boleh punya satu quiz aktif; Quiz Box lain yang disentuh saat quiz berjalan diabaikan.
  - Jika pemain disconnect saat quiz, kendaraan jadi bot dan quiz dibatalkan.
  - Jika pemain melewati garis finish saat quiz aktif (kendaraan sudah berhenti sebelum garis), tidak ada kasus khusus; Quiz Box tidak ditempatkan dalam 30 unit dari garis finish.
  - Quiz Box ditempatkan di **bagian trek yang lebar dan lurus**, tidak di tikungan tajam atau di atas ramp.
- **Implementasi:** gunakan satu state machine per kendaraan: `DRIVING → QUIZ_FROZEN → (DRIVING | STUNNED) → DRIVING`.

---

## 7. Multiplayer (Socket.io)

### 7.1 Arsitektur
- **Server authoritative** untuk: quiz, item, stun, posisi lap/ranking, hasil akhir.
- **Client** mengirim *input* (throttle, steer, drift, useItem) ±30 Hz; server broadcast *snapshot* 20 Hz; client melakukan **interpolasi** untuk pemain lain dan **client-side prediction** ringan untuk pemain lokal.
- Bot untuk room multiplayer dijalankan **di server**.

### 7.2 Daftar Event

**Client → Server**
| Event | Payload |
|---|---|
| `room:create` | `{ name, vehicle }` |
| `room:join` | `{ code, name, vehicle }` |
| `room:setVehicle` | `{ vehicle }` |
| `room:ready` | `{ ready: boolean }` |
| `room:start` | `{ botFill: true }` (host saja) |
| `room:leave` | `{}` (keluar dari room) |
| `player:input` | `{ seq, throttle, steer, drift, t }` |
| `quiz:answer` | `{ quizId, choiceIndex }` |
| `item:use` | `{}` |

**Server → Client**
| Event | Payload |
|---|---|
| `room:state` | daftar pemain, host, status |
| `race:countdown` | `{ seconds }` |
| `race:start` | `{ seed, trackId, grid }` |
| `state:snapshot` | `{ tick, players: [{id,pos,rot,speed,lap,stunUntil,quizUntil,item,boostUntil}], projectiles: [...] }` |
| `quiz:question` | `{ quizId, question, options, expiresAt }` |
| `quiz:result` | `{ correct, reward: 'boost'|'rocket'|null, funFact }` |
| `player:stunned` | `{ id, until, reason }` |
| `item:rocketFired` / `item:rocketHit` | detail proyektil |
| `race:finish` | `{ id, place, time }` |
| `race:results` | `{ standings }` |

Wajib: validasi semua input di server, rate-limit event, sanitasi nama pemain, handle disconnect (kendaraan jadi bot).

---

## 8. Bot AI

- Mengikuti `waypoints[]` dengan **steering pure-pursuit** (look-ahead tergantung kecepatan).
- Memilih garis balap sedikit acak (offset lateral) supaya tidak berbaris.
- **Rubber-banding ringan**: bot yang jauh di depan melambat ≤8%, yang jauh tertinggal bisa lebih cepat ≤8%.
- Menggunakan item: Boost saat lurus, Rocket jika ada lawan dalam jarak 40 unit di depan.
- 3 tingkat kesulitan: `easy | normal | hard` (mempengaruhi kecepatan target, akurasi quiz, dan reaksi).
- Menghindari tabrakan dasar dengan kendaraan di depan (steering separation).

---

## 9. HUD & UI

- Speedometer, nomor lap (`1/3`), posisi (`1st`), minimap trek dengan titik pemain, slot item, timer race.
- Layar: **Menu → Lobby → Pilih Kendaraan (preview 3D) → Countdown 3-2-1 → Race → Hasil**.
- Responsif (desktop utama; kontrol sentuh sebagai bonus).
- Gaya UI: cerah, tropis, font tebal rounded (Google Fonts, misal *Fredoka*), animasi halus.

### Kontrol
| Aksi | Keyboard |
|---|---|
| Gas / Rem | `W/S` atau `↑/↓` |
| Belok | `A/D` atau `←/→` |
| Drift | `Shift` |
| Gunakan item | `Space` |
| Jawab quiz | `1 2 3 4` |

**Stik/gamepad** (standard mapping) juga didukung: stik kiri belok, `RT` gas, `LT` rem, `A` drift, `X` item, D-pad sebagai alternatif.

---

## 10. Konfigurasi (`config.js`)

```js
export const CONFIG = {
  LAPS: 3,
  QUIZ_TIME_MS: 10000,
  QUIZ_FREEZE_VEHICLE: true,   // kendaraan berhenti saat menjawab
  QUIZ_BRAKE_MS: 500,
  STUN_MS: 5000,
  BOOST_MS: 3000,
  BOOST_MULT: 1.4,
  ROCKET_SPIN_MS: 2000,
  HIT_IMMUNITY_MS: 1500,
  QUIZBOX_RESPAWN_MS: 8000,
  MAX_PLAYERS: 8,
  SERVER_TICK_HZ: 20,
  INPUT_HZ: 30,
};
```
Semua angka gameplay **harus** dari file ini, tidak ada *magic number* tersebar.

---

## 11. Roadmap & Task (Kerjakan Berurutan)

Setiap fase harus **berjalan dan bisa dites** sebelum lanjut. Update `docs/PROGRESS.md` setelah tiap fase.

### Fase 0 – Setup
- [ ] Inisialisasi proyek, `npm install` (express, socket.io, three, vite)
- [ ] Script `npm run dev` (server + client) dan `npm start`

### Fase 1 – Dunia 3D
- [ ] Renderer, kamera chase, loop game, resize
- [ ] Terrain pasir + laut + langit + pencahayaan
- [ ] Trek spline + marka + dekorasi (pohon kelapa, batu)
- **Selesai jika:** map terlihat bagus dan stabil ≥ 55 FPS

### Fase 2 – Kendaraan
- [ ] 3 model prosedural dengan detail sesuai bagian 4.1
- [ ] Layar pilih kendaraan dengan preview 3D berputar
- [ ] Fisika arcade + perbedaan stat + permukaan pasir
- **Selesai jika:** ketiganya terasa berbeda saat dikendarai

### Fase 3 – Balapan Singleplayer
- [ ] Checkpoint, lap, posisi, finish, countdown
- [ ] Bot (waypoint) sampai 7 lawan
- [ ] HUD lengkap + minimap

### Fase 4 – Quiz & Item
- [ ] Quiz Box 3D + respawn
- [ ] Panel quiz 10 detik, 50+ soal
- [ ] Kendaraan berhenti (rem otomatis + mode ghost) selama menjawab, state machine `DRIVING → QUIZ_FROZEN → STUNNED`
- [ ] Benar → Boost/Rocket acak, salah → stun 5 detik
- [ ] Rocket homing + spin-out + efek visual

### Fase 5 – Multiplayer
- [ ] Lobby/room code, ready, host start
- [ ] Sinkronisasi snapshot + interpolasi
- [ ] Quiz, item, stun otoritatif server
- [ ] Bot mengisi slot kosong, disconnect → bot

### Fase 6 – Polish
- [ ] Partikel (debu, air, boost), SFX, musik
- [ ] Layar hasil, animasi UI, kontrol sentuh
- [ ] Optimasi performa, bugfix, dokumentasi

---

## 12. Standar Kode

- JavaScript modern (ES2022), modul ES, 1 kelas/tanggung jawab per file.
- Komentar singkat berbahasa Indonesia atau Inggris, konsisten.
- Jangan membuat objek baru tiap frame (reuse `Vector3`), dispose geometri/material yang tak dipakai.
- Pisahkan **logika** (state, aturan) dari **render** supaya server dan bot bisa memakai logika yang sama.
- Tangani error jaringan dengan baik; game tidak boleh crash saat koneksi putus.
- Tidak ada dependensi tak perlu. Tidak ada API key/hardcoded secret.

## 13. Definition of Done (Checklist Akhir)

- [x] `npm install && npm run dev` langsung menjalankan game
- [x] Bisa main solo vs bot dan multiplayer 2+ browser
- [x] 3 kendaraan terlihat detail dan beda karakter
- [x] Map pantai terlihat menarik dan stabil FPS
- [x] Quiz: 10 detik, kendaraan berhenti selama menjawab, benar → Boost/Rocket, salah → stun 5 detik
- [x] Server memvalidasi quiz & item (tidak bisa curang dari client)
- [x] README ini tetap akurat terhadap kode

## 14. Aturan Kerja untuk AI

1. Kerjakan **satu fase per sesi**, jangan loncat.
2. Jika ada yang ambigu, pilih keputusan paling sederhana, **catat asumsi** di `docs/PROGRESS.md`.
3. Jangan mengubah struktur folder atau nama event socket tanpa memperbarui README.
4. Setiap selesai fase, tulis: apa yang selesai, cara menjalankan/mengetes, dan masalah yang tersisa.
5. Prioritaskan **game yang bisa dimainkan** dibanding fitur ekstra.
