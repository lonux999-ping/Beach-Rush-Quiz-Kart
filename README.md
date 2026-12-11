# Beach Rush Quiz Kart

Balapan kart 3D di pantai dengan kuis fakta dan item boost/rocket. Game
berjalan sepenuhnya di browser (statis), jadi bisa di-hosting gratis di
GitHub Pages tanpa server.

## Fitur

- 3 kendaraan (Motor, Sedan, Jeep) dengan karakter berbeda.
- 3 lap, checkpoint, posisi, dan layar klasemen.
- Kotak quiz 10 detik: jawab benar dapat boost/rocket, salah atau waktu habis
  menyebabkan stun.
- Rocket mengikuti lawan terdekat, boost mempercepat dan melebarkan kamera.
- 7 bot dengan tiga tingkat kesulitan saat bermain sendiri.

## Menjalankan lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

`npm run build` menghasilkan `dist/` (statis, siap GitHub Pages).
`npm run preview` menjalankan build lokal.

## Deployment GitHub Pages

1. Push kode ke repository GitHub (branch `main`).
2. Di repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push atau jalankan **Actions → Deploy to GitHub Pages → Run workflow**.
4. Setelah selesai, URL tersedia di **Settings → Pages** dan hasil deployment.

Workflow `.github/workflows/deploy-pages.yml` mem-build `dist/` dan
mengupload-nya ke GitHub Pages. `dist/` tidak di-commit; build dilakukan di CI.

Repo project page (mis. `https://username.github.io/repo/`) didukung karena
Vite memakai `base: './'`, sehingga aset dimuat dengan path relatif. Tidak ada
server, database, atau API yang dibutuhkan.

## Kontrol

- `W/S`: gas/rem, `A/D`: belok, `Shift`: drift, `Space`: pakai item.
- `1–4`: jawab quiz (atau tombol layar).
- `M` / tombol 🔊: bunyi.
- Gamepad standard mapping didukung; kontrol sentuh otomatis di perangkat sentuh.

## Struktur utama

- `client/src/core/Game.js`: loop tampilan, input lokal, balapan, HUD.
- `client/src/gameplay/RaceManager.js`: checkpoint, lap, posisi, hasil.
- `client/src/gameplay/QuizBox.js` / `ItemSystem.js`: quiz dan item.
- `client/src/ui/Lobby.js`: menu utama.
- `client/src/ui/VehicleSelect.js`: pilih kendaraan.
- `client/src/data/questions.json`: bank soal.
- `dist/`: hasil build statis (tidak di-commit).
