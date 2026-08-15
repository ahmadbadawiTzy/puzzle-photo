import type { Vec3 } from '../utils/Utils';

export interface HandResult {
  landmarks: Vec3[][];
  handedness: unknown[][];
}

// Loader & deteksi MediaPipe Tasks Vision HandLandmarker (mode VIDEO, 2 tangan).
// Resource lokal: /wasm (FilesetResolver) + /models/hand_landmarker.task.
// Bundle runtime di-import secara dinamis HANYA saat berjalan di browser
// (client-side), sehingga tidak pernah dievaluasi saat SSR/pre-render Next.js.
export class HandTracking {
  static readonly WASM_URL = '/wasm';
  static readonly MODEL_URL = '/models/hand_landmarker.task';

  private landmarker: any = null;

  private async loadMediaPipeLib() {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return import('../mediapipe/vision_bundle.mjs');
  }

  async load(): Promise<void> {
    if (this.landmarker) return;

    const { FilesetResolver, HandLandmarker } = await this.loadMediaPipeLib();
    const vision = await FilesetResolver.forVisionTasks(HandTracking.WASM_URL);

    const options = {
      baseOptions: { modelAssetPath: HandTracking.MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    };

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, options);
    } catch (gpuErr) {
      // Fallback CPU bila delegate GPU tidak didukung device/browser.
      options.baseOptions.delegate = 'CPU';
      this.landmarker = await HandLandmarker.createFromOptions(vision, options);
    }
  }

  detect(videoElement: HTMLVideoElement, timestampMs: number): HandResult | null {
    if (!this.landmarker || !videoElement || !videoElement.videoWidth) return null;
    try {
      const result = this.landmarker.detectForVideo(videoElement, timestampMs);
      if (!result || !result.landmarks || result.landmarks.length === 0) return null;

      const landmarks: Vec3[][] = result.landmarks.map((lm: any[]) =>
        lm.map((p: any) => ({ x: p.x, y: p.y, z: p.z }))
      );
      // Field benar dari HandLandmarker adalah `handednesses` (jamak).
      // `result.handedness` (tunggal) selalu undefined → handedness kosong
      // → label kiri/kanan hilang → frame tak pernah terbentuk.
      const handedness: unknown[][] = result.handednesses || result.handedness || [];
      return { landmarks, handedness };
    } catch (e: any) {
      if (e && e.message && e.message.includes('placeholder')) return null;
      throw e;
    }
  }

  close(): void {
    try {
      if (this.landmarker && typeof this.landmarker.close === 'function') {
        this.landmarker.close();
      }
    } catch {
      // abaikan — bersih-bersih saat teardown.
    }
    this.landmarker = null;
  }
}
