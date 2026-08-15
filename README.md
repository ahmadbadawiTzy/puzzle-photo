# PuzzlePhoto

Aplikasi kamera berbasis browser (100% client-side) yang dibangun dengan
**Next.js (App Router) + React + TypeScript**. Pengguna membentuk frame foto
**persegi 1:1** dengan melakukan **pinch pada kedua tangan**, foto diambil
otomatis saat **kedua pinch dilepas**, lalu foto menjadi **puzzle geser 3×3**
yang harus disusun ulang. Foto dapat diunduh setelah puzzle selesai.

Semua computer vision berjalan di browser (client-side) — tidak ada backend,
database, atau API server.

## Fitur

- Akses kamera & live preview (`getUserMedia`, fallback constraint longgar).
- Deteksi dua tangan real-time via **MediaPipe Tasks Vision HandLandmarker**
  lokal (`numHands: 2`, confidence 0.4, GPU→CPU fallback). Bundle + WASM + model
  semuanya lokal di project — tanpa CDN saat runtime.
- Pinch detection independen per tangan (Thumb Tip #4 + Index Tip #8) dengan
  threshold **relatif terhadap ukuran tangan** (`distance / handSize`) dan
  **hysteresis** (masuk pinch `ratio < 0.30`, lepas `ratio > 0.40`).
- Frame **persegi 1:1**: posisi = titik tengah kedua tangan, ukuran = jarak
  kontrol × `SCALE_FACTOR`, di-clamp `[min, max]` dan ke dalam kamera.
- Smoothing ringan (posisi tangan + center + ukuran) agar frame stabil.
- **Capture hanya pada transisi BOTH_PINCH → RELEASE** (edge detection) —
  tidak pernah diambil saat masih menahan pinch. Satu release = satu foto.
- **Cooldown 3 detik** setelah capture (berbasis `performance.now()`).
- Mirror-aware: handedness di-flip agar tangan kiri tetap kiri di preview mirror.
- Crop akurat mengikuti frame persegi (`object-fit: cover` + mirror), hasil 1:1.
- Puzzle grid 3×3 dengan swap drag-and-drop (Pointer Events) + tap-to-swap +
  keyboard (Enter/Space).
- Download foto hasil format JPEG, nama `puzzlephoto-result.jpg`.

## Performa

- Loop computer vision **terpisah dari React**. Posisi landmark/frame per frame
  disimpan di refs mutable (bukan React state) dan digambar langsung ke canvas.
- React hanya menerima event penting: status, capture, error, mode.
- Render FPS (rAF) dipisah dari detection FPS: deteksi MediaPipe dibatasi ±30 FPS
  (`DETECT_INTERVAL_MS = 33`) agar CPU/GPU efisien tanpa menurunkan kelancaran.
- Camera stream, rAF, MediaPipe instance, dan object URL dibersihkan saat
  unmount / transisi puzzle → tidak ada memory leak.
- Saat puzzle aktif, MediaPipe & CV loop dihentikan (`engine.pause()`).

## Cara Menjalankan

```bash
npm install
npm run dev        # development → http://localhost:3000
```

Build & production:

```bash
npm run build
npm run start      # production → http://localhost:3000
```

> getUserMedia butuh secure context: gunakan `localhost`, HTTPS, atau deploy Vercel.

## Struktur Folder

```
puzzlephoto/
├── app/
│   ├── layout.tsx        # metadata SEO + root layout
│   ├── page.tsx          # App state machine (camera → puzzle → solved)
│   └── globals.css       # desain fullscreen putih/hitam/abu-abu
├── components/
│   ├── CameraView.tsx    # video + canvas overlay + status
│   ├── HandOverlay.tsx   # canvas landmark (digambar oleh engine)
│   ├── FrameOverlay.tsx  # canvas frame persegi
│   ├── StatusOverlay.tsx # status + HUD debug
│   ├── CapturePreview.tsx# panel foto hasil capture + aksi
│   ├── PuzzleBoard.tsx   # grid puzzle drag-and-drop
│   ├── DownloadButton.tsx# tombol download (browser API)
│   └── ErrorBanner.tsx   # banner error global
├── lib/
│   ├── camera/Camera.ts        # getUserMedia + lifecycle
│   ├── handTracking/           # HandLandmarker (client-only, dynamic import)
│   ├── gesture/Gesture.ts      # pinch, hysteresis, release-edge, cooldown
│   ├── frame/Frame.ts          # frame 1:1, cover-mapping, clamping
│   ├── photo/Photo.ts          # capture, crop, square, flip, export
│   ├── puzzle/Puzzle.ts        # split grid, shuffle, swap, validasi
│   ├── utils/Utils.ts          # clamp, distance, fisherYates
│   ├── mediapipe/              # bundle runtime lokal (dynamic import)
│   └── engine/
│       ├── VisionEngine.ts     # CV loop terpisah dari React
│       └── draw.ts             # render landmark/frame ke canvas
├── public/
│   ├── models/hand_landmarker.task
│   └── wasm/                   # vision_wasm_internal(.nosimd).js/.wasm
└── next.config.mjs
```

## MediaPipe Lokal

Model dan runtime dimuat dari path `public/` sehingga selalu tersedia setelah
deploy:

- Model: `/models/hand_landmarker.task`
- WASM: `/wasm/vision_wasm_internal.js` + `.wasm` (dan varian `nosimd`)

Bundle `lib/mediapipe/vision_bundle.mjs` di-import secara **dinamis** hanya di
dalam browser (client-side lifecycle) sehingga tidak pernah dievaluasi saat SSR.

## Debug / Kalibrasi

- `?debug=1` (atau `?debugbox=1`) untuk menampilkan HUD metrik + kotak statis di
  tengah kamera (diagnosis posisi frame).
- Tekan `D` untuk toggle HUD debug.

## Deploy ke Vercel

1. Push project ke repository Git (GitHub/GitLab/Bitbucket).
2. Import ke Vercel (`vercel` CLI atau dashboard).
3. Framework preset: **Next.js** — build command `next build`, output `./.next`.
4. Tidak perlu environment variable / database / backend.

## Teknologi

- Next.js 16 (App Router), React 19, TypeScript
- MediaPipe Tasks Vision (HandLandmarker, mode VIDEO, 2 tangan) — lokal/offline
- Web Camera API (`getUserMedia`)
- Canvas API — overlay & capture/crop
- Pointer Events — drag-and-drop lintas device
- CSS Grid — layout board puzzle responsif
