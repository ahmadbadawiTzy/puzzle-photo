import type { Vec2, Vec3 } from '../utils/Utils';
import { Camera } from '../camera/Camera';
import { HandTracking } from '../handTracking/HandTracking';
import type { HandResult } from '../handTracking/HandTracking';
import { Frame } from '../frame/Frame';
import type { FrameResult, FrameRect, FrameController, FrameConfig } from '../frame/Frame';
import { Gesture } from '../gesture/Gesture';
import type { GestureResult, GestureConfig } from '../gesture/Gesture';
import { Photo } from '../photo/Photo';
import { drawOverlay } from './draw';
import type { HandData } from './draw';

// Landmark smoothing: alpha = porsi titik baru per frame.
const LANDMARK_SMOOTH_ALPHA = 0.6;
// Pisahkan render FPS (rAF ~60) dari detection FPS (~30): deteksi maksimal
// tiap interval ini agar tidak membebani MediaPipe secara berlebihan.
const DETECT_INTERVAL_MS = 33;
// Jeda hitung mundur SEBELUM foto diambil: saat pinch dilepas, tunggu 3 detik
// (countdown 3-2-1) baru capture. Memberi waktu user berpose tanpa menyentuh.
const CAPTURE_DELAY_MS = 3000;

export interface EngineCallbacks {
  onStatus: (text: string) => void;
  onCapture: (canvas: HTMLCanvasElement) => void;
  onError: (message: string) => void;
  onDebug: (text: string) => void;
  onDebugVisible: (visible: boolean) => void;
  // Laporan sisa hitung mundur (ms) sebelum foto diambil, untuk UI
  // countdown. Dipanggil tiap detik berubah, dan 0 saat foto diambil.
  onCountdown: (remainingMs: number) => void;
}

interface SmoothedHand {
  points: Vec2[];
}

// Orchestrator computer vision, SEPENUHNYA terpisah dari React.
// React hanya menerima event penting (status, capture, error) via callbacks;
// posisi landmark/frame per-frame disimpan di refs mutable internal.
export class VisionEngine {
  private video: HTMLVideoElement;
  private handCtx: CanvasRenderingContext2D;
  private frameCtx: CanvasRenderingContext2D;
  private cb: EngineCallbacks;

  private camera: Camera;
  private tracking: HandTracking;
  private frame: Frame;
  private gesture: Gesture;

  private rafId = 0;
  private running = false;
  private lastVideoTime = -1;
  private lastDetectTime = 0;

  private frameCtrl: FrameController;
  private smoothedHands: Record<string, SmoothedHand> = {};
  private lastValidFrame: FrameRect | null = null;

  private statusText = '';
  private lastDebugText = '';
  private lastCountdownSecond = -1;

  // Hitung mundur sebelum capture: di-latch saat pinch dilepas, capture
  // dieksekusi setelah CAPTURE_DELAY_MS berlalu.
  private capturePending = false;
  private captureStartTime = 0;

  debug = false;
  debugBox = false;
  handsCount = 0;

  constructor(video: HTMLVideoElement, handCanvas: HTMLCanvasElement, frameCanvas: HTMLCanvasElement, cb: EngineCallbacks) {
    this.video = video;
    this.handCtx = handCanvas.getContext('2d')!;
    this.frameCtx = frameCanvas.getContext('2d')!;
    this.cb = cb;

    this.camera = new Camera();
    this.tracking = new HandTracking();
    this.frame = new Frame();
    this.gesture = new Gesture();
    this.frameCtrl = this.frame.createController();
  }

  setConfig(frameConfig: Partial<FrameConfig> | null, gestureConfig: Partial<GestureConfig> | null): void {
    if (frameConfig) this.frame.setConfig(frameConfig);
    if (gestureConfig) this.gesture.setConfig(gestureConfig);
  }

  // ------------------------------------------------------------------
  // Lifecycle
  // ------------------------------------------------------------------
  async start(): Promise<void> {
    this.setStatus('Meminta akses kamera…');
    try {
      if (!Camera.isSupported()) {
        this.cb.onError('Kamera tidak didukung browser ini.');
        return;
      }
      await Camera.start(this.video);
    } catch (err) {
      this.handleCameraError(err);
      return;
    }
    this.setStatus('Memuat model deteksi tangan…');
    try {
      await this.tracking.load();
    } catch {
      this.cb.onError('Gagal memuat model MediaPipe. Muat ulang halaman lalu coba lagi.');
      return;
    }
    this.startLoop();
    this.setStatus('Posisikan kedua tangan');
  }

  // Setelah error → coba lagi dari awal (permintaan kamera baru).
  async retry(): Promise<void> {
    await this.start();
  }

  pause(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  resume(): void {
    this.frameCtrl = this.frame.createController();
    this.gesture.resetDetection();
    this.lastValidFrame = null;
    this.lastVideoTime = -1;
    this.lastDetectTime = 0;
    this.capturePending = false;
    this.lastCountdownSecond = -1;
    this.video.play().catch(() => undefined);
    this.startLoop();
    this.setStatus('Atur frame — lepaskan untuk foto');
  }

  // "Ambil Ulang": bersihkan foto & controller, aktifkan kembali deteksi.
  retake(): void {
    this.frameCtrl = this.frame.createController();
    this.gesture.resetDetection();
    this.lastValidFrame = null;
    this.lastVideoTime = -1;
    this.lastDetectTime = 0;
    this.capturePending = false;
    this.lastCountdownSecond = -1;
    this.video.play().catch(() => undefined);
    this.startLoop();
    this.setStatus('Atur frame — lepaskan untuk foto');
  }

  stop(): void {
    this.pause();
    this.tracking.close();
    Camera.stop();
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.rafId = requestAnimationFrame(this.tick);
  }

  // ------------------------------------------------------------------
  // CV loop — render FPS (rAF) dipisah dari detection FPS (DETECT_INTERVAL_MS)
  // ------------------------------------------------------------------
  private tick = (timestamp: number): void => {
    if (!this.running) return;

    const vTime = this.video.currentTime;
    const now = performance.now();
    if (Number.isFinite(vTime) && vTime !== this.lastVideoTime && now - this.lastDetectTime >= DETECT_INTERVAL_MS) {
      this.lastVideoTime = vTime;
      this.lastDetectTime = now;
      const result = this.tracking.detect(this.video, timestamp);
      if (result) {
        this.processDetection(result);
      } else {
        this.processNoHands();
      }
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private processNoHands(): void {
    const now = performance.now();
    const g = this.gesture.update({ landmarks: [], handedness: [] }, now);

    // Pinch dilepas (atau tangan hilang tepat setelah lepas) → hitung mundur.
    this.startCaptureCountdown(g, now);
    if (this.capturePending) {
      this.updateCountdown(now);
      if (this.capturePending) {
        // Masih hitung mundur: gambar overlay beku (frame terakhir) & keluar.
        drawOverlay(this.handCtx, this.frameCtx, {
          hands: [],
          frame: this.lastValidFrame,
          state: this.lastValidFrame ? Frame.STATE.FRAME_ACTIVE : Frame.STATE.NONE,
          debugBox: this.debugBox,
          w: this.video.clientWidth,
          h: this.video.clientHeight,
        });
      }
      return;
    }

    this.setStatus('Deteksi kedua tangan');
    this.emitDebug(g, null);
    drawOverlay(this.handCtx, this.frameCtx, {
      hands: [],
      frame: null,
      state: this.frameCtrl.state,
      debugBox: this.debugBox,
      w: this.video.clientWidth,
      h: this.video.clientHeight,
    });
  }

  private processDetection(result: HandResult): void {
    const dispW = this.video.clientWidth || this.video.videoWidth || 640;
    const dispH = this.video.clientHeight || this.video.videoHeight || 480;
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    const now = performance.now();

    // 1) Pinch per tangan + edge release.
    const g = this.gesture.update(result, now);

    // 2) Titik kontrol per tangan → display px. Hanya di-update saat tangan
    //    RAW-pinching (bukan official): selama window debounce release, frame
    //    membeku di posisi pinch terakhir, bukan mengikuti tangan yang lepas.
    const { left, right } = this.splitRawHands(result);
    const leftCtrl = g.leftPinchingRaw ? this.controlInDisplay(left, dispW, dispH, vw, vh) : null;
    const rightCtrl = g.rightPinchingRaw ? this.controlInDisplay(right, dispW, dispH, vw, vh) : null;

    // 2b) Landmark display (smoothed) + statistik pinch.
    const handsData = this.buildHandsData(result, dispW, dispH, vw, vh, g);

    // 3) Frame bounding box — hanya terbentuk saat kedua tangan pinch.
    const frameState: FrameResult = this.frame.update(this.frameCtrl, leftCtrl, rightCtrl, g.bothPinching, dispW, dispH, now);

    // 4) SELALU simpan lastValidFrame = frame terbaru (setelah smoothing)
    //    selama kedua tangan masih pinch — dipakai capture saat release.
    if (g.bothPinching && frameState.frame && frameState.frame.isValid) {
      this.lastValidFrame = frameState.frame;
    }

    // 5) Overlay (canvas, bukan React).
    drawOverlay(this.handCtx, this.frameCtx, {
      hands: handsData,
      frame: frameState.frame,
      state: frameState.state,
      debugBox: this.debugBox,
      w: dispW,
      h: dispH,
    });

    // 6) Pinch dilepas (edge BOTH_PINCH → RELEASE) → mulai countdown 3 detik.
    this.startCaptureCountdown(g, now);
    if (this.capturePending) {
      this.updateCountdown(now);
      if (this.capturePending) {
        // Masih hitung mundur → gambar overlay beku & keluar.
        drawOverlay(this.handCtx, this.frameCtx, {
          hands: handsData,
          frame: this.lastValidFrame,
          state: this.lastValidFrame ? Frame.STATE.FRAME_ACTIVE : Frame.STATE.NONE,
          debugBox: this.debugBox,
          w: dispW,
          h: dispH,
        });
      }
      return;
    }

    // 7) Status.
    this.updateStatus(g, handsData.length, frameState);
    this.emitDebug(g, frameState);
  }

  private splitRawHands(result: HandResult): { left: Vec3[] | null; right: Vec3[] | null } {
    let left: Vec3[] | null = null;
    let right: Vec3[] | null = null;
    for (let i = 0; i < result.landmarks.length; i++) {
      const label = Gesture.handednessLabel(result.handedness, i);
      if (label === 'Left') left = result.landmarks[i];
      else if (label === 'Right') right = result.landmarks[i];
    }
    return { left, right };
  }

  private controlInDisplay(hand: Vec3[] | null, dispW: number, dispH: number, vw: number, vh: number): Vec2 | null {
    const c = Frame.controlPoint(hand);
    if (!c) return null;
    return Frame.intrinsicToDisplay(c.x, c.y, dispW, dispH, vw, vh);
  }

  private buildHandsData(result: HandResult, dispW: number, dispH: number, vw: number, vh: number, g: GestureResult): HandData[] {
    const list: HandData[] = [];
    for (let i = 0; i < result.landmarks.length; i++) {
      const label = Gesture.handednessLabel(result.handedness, i) || `hand-${i}`;
      const pts = result.landmarks[i].map((p) => Frame.intrinsicToDisplay(p.x, p.y, dispW, dispH, vw, vh));
      const prev = this.smoothedHands[label];
      const sm = prev
        ? pts.map((p, k) =>
            prev.points[k]
              ? {
                  x: prev.points[k].x + (p.x - prev.points[k].x) * LANDMARK_SMOOTH_ALPHA,
                  y: prev.points[k].y + (p.y - prev.points[k].y) * LANDMARK_SMOOTH_ALPHA,
                }
              : { x: p.x, y: p.y }
          )
        : pts.map((p) => ({ x: p.x, y: p.y }));
      this.smoothedHands[label] = { points: sm };

      const pinch = label === 'Left' ? g.leftPinching : g.rightPinching;
      const ratio = label === 'Left' ? g.leftRatio : g.rightRatio;
      list.push({ label, points: sm, pinch, ratio, near: ratio < Gesture.NEAR_RATIO });
    }
    for (const label of Object.keys(this.smoothedHands)) {
      if (!list.some((h) => h.label === label)) delete this.smoothedHands[label];
    }
    this.handsCount = list.length;
    return list;
  }

  private updateStatus(g: GestureResult, nHands: number, frameState: FrameResult): void {
    if (g.bothPinching) {
      this.setStatus('Atur frame — lepaskan untuk foto');
      return;
    }
    if (g.leftPinching || g.rightPinching) {
      this.setStatus('Pinch dengan kedua tangan');
    } else if (nHands === 0) {
      this.setStatus('Deteksi kedua tangan');
    } else if (nHands === 1) {
      this.setStatus('Tunjukkan kedua tangan');
    } else {
      this.setStatus('Pinch dengan kedua tangan');
    }
  }

  private emitDebug(g: GestureResult, frameState: FrameResult | null): void {
    if (!this.debug) return;
    const gc = this.gesture.getConfig();
    const text = [
      `Hands: ${this.handsCount}`,
      `Left Pinch: ${g.leftPinching}`,
      `Right Pinch: ${g.rightPinching}`,
      `Both Pinch: ${g.bothPinching}`,
      `Frame Active: ${!!(frameState && frameState.frame && frameState.state === Frame.STATE.FRAME_ACTIVE)}`,
      `Frame Size: ${frameState && frameState.frame ? Math.round(frameState.frame.size) : 'n/a'}`,
      `Frame X: ${frameState && frameState.frame ? Math.round(frameState.frame.x) : 'n/a'}`,
      `Frame Y: ${frameState && frameState.frame ? Math.round(frameState.frame.y) : 'n/a'}`,
      `L ratio: ${Number.isFinite(g.leftRatio) ? g.leftRatio.toFixed(2) : '—'}`,
      `R ratio: ${Number.isFinite(g.rightRatio) ? g.rightRatio.toFixed(2) : '—'}`,
      `Countdown: ${this.capturePending ? 'aktif' : 'off'}`,
      `pinch <${gc.pinchThreshold.toFixed(2)}`,
    ].join('\n');
    if (text !== this.lastDebugText) {
      this.lastDebugText = text;
      this.cb.onDebug(text);
    }
  }

  private setStatus(text: string): void {
    if (this.statusText === text) return;
    this.statusText = text;
    this.cb.onStatus(text);
  }

  // Mulai hitung mundur 3 detik saat pinch dilepas (edge captureRequested,
  // sekali). Hanya bila ada frame valid terakhir dari pose pinch.
  private startCaptureCountdown(g: GestureResult, now: number): void {
    if (this.capturePending) return;
    if (!g.captureRequested || !this.lastValidFrame || !this.lastValidFrame.isValid) return;
    this.capturePending = true;
    this.captureStartTime = now;
    this.lastCountdownSecond = -1;
    this.updateCountdown(now);
  }

  // Lanjutkan hitung mundur: laporkan sisa detik ke UI hanya saat angkanya
  // berubah (bukan tiap frame). Setelah CAPTURE_DELAY_MS berlalu, eksekusi
  // capture.
  private updateCountdown(now: number): void {
    if (!this.capturePending) return;
    const remaining = Math.max(0, this.captureStartTime + CAPTURE_DELAY_MS - now);
    const sec = Math.ceil(remaining / 1000);
    if (sec !== this.lastCountdownSecond) {
      this.lastCountdownSecond = sec;
      this.setStatus(sec > 0 ? `Foto dalam ${sec}` : 'Mengambil foto…');
      this.cb.onCountdown(remaining);
    }
    if (remaining <= 0) {
      this.capturePending = false;
      this.performCapture();
    }
  }

  // ------------------------------------------------------------------
  // Capture
  // ------------------------------------------------------------------
  private performCapture(): void {
    if (!this.lastValidFrame || !this.lastValidFrame.isValid) return;
    this.setStatus('Mengambil foto…');

    try {
      const snapshot = Photo.snapshotVideo(this.video);
      const intrinsic = Frame.displayToIntrinsicCover(
        this.lastValidFrame,
        this.video.clientWidth,
        this.video.clientHeight,
        snapshot.width,
        snapshot.height
      );
      // Crop persis sesuai lastValidFrame — kotak 1:1 terakhir saat masih pinch.
      const cropped = Photo.cropCanvas(snapshot, intrinsic);
      if (cropped.width <= 0 || cropped.height <= 0) throw new Error('empty crop');
      const photo = Photo.flipHorizontal(cropped);
      this.pause();
      this.setStatus('Foto diambil');
      this.cb.onCapture(photo);
    } catch {
      // Loop tetap berjalan — user bisa langsung coba pinch lagi.
      this.setStatus('Atur frame — lepaskan untuk foto');
      this.cb.onError('Gagal mengambil foto (area crop tidak valid). Coba pinch lagi.');
    }
  }

  private handleCameraError(err: unknown): void {
    const name = (err as { name?: string })?.name;
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      this.cb.onError('Tidak ada kamera terdeteksi. Hubungkan kamera lalu coba lagi.');
    } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      this.cb.onError('Akses kamera ditolak. Izinkan akses di pengaturan browser lalu tekan Coba Lagi.');
    } else if (name === 'OverconstrainedError') {
      this.cb.onError('Kamera tidak memenuhi kebutuhan resolusi. Coba lagi.');
    } else {
      this.cb.onError(`Gagal mengakses kamera (${name || 'unknown'}).`);
    }
  }
}
