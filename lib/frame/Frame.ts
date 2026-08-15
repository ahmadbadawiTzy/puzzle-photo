import type { Vec2, Vec3 } from '../utils/Utils';
import { clamp } from '../utils/Utils';

export const FRAME_STATE = {
  NONE: 'NONE',
  HOLDING: 'HOLDING',
  FRAME_ACTIVE: 'FRAME_ACTIVE',
} as const;

export type FrameState = (typeof FRAME_STATE)[keyof typeof FRAME_STATE];

export interface FrameRect {
  cx: number;
  cy: number;
  size: number;
  x: number;
  y: number;
  width: number;
  height: number;
  isValid: boolean;
}

export interface FrameResult {
  state: FrameState;
  frame: FrameRect | null;
  cx: number | null;
  cy: number | null;
  size: number;
}

export interface FrameController {
  left: Vec2 | null;
  right: Vec2 | null;
  frame: { x: number; y: number; width: number; height: number } | null;
  lastActiveTime: number;
  state: FrameState;
}

export interface FrameConfig {
  minFrameSize: number;
  maxFrameSize: number;
  controlSmoothAlpha: number;
}

export const FRAME_DEFAULTS: FrameConfig = {
  minFrameSize: 0.18,
  maxFrameSize: 0.9,
  controlSmoothAlpha: 0.4,
};

// ============================================================
// SECTION 2 — FRAME KOTAK 1:1, HANYA MUNCUL SAAT DUA TANGAN PINCH
// ------------------------------------------------------------
// - Frame TIDAK digambar sama sekali kecuali KEDUA tangan sedang pinch.
// - Saat kedua tangan pinch, dua "pinch point" (midpoint thumb-index tiap
//   tangan) menentukan ukuran frame: sisi = jarak kedua pinch point, frame
//   berbentuk KOTAK 1:1 yang berpusat di titik tengah keduanya.
// - MAKIN DIJAUHKAN kedua tangan → MAKIN BESAR frame; makin didekatkan →
//   makin kecil. Tidak ada parameter lain yang menentukan ukuran.
// - Koordinat sudah dalam display px (dikonversi dari normalized via
//   intrinsicToDisplay). Clamping menjaga frame tetap di dalam kamera dan
//   tidak lebih kecil dari ukuran minimum.
// - Smoothing EMA (alpha 0.3–0.5) diterapkan pada pinch point kiri/kanan.
// - Selama kedua tangan pinch, `lastValidFrame` selalu di-update oleh
//   pemanggil (VisionEngine) memakai frame hasil update ini.
// ============================================================
export class Frame {
  static readonly THUMB_TIP = 4;
  static readonly INDEX_TIP = 8;
  static readonly STATE = FRAME_STATE;

  private config: FrameConfig = { ...FRAME_DEFAULTS };

  getConfig(): FrameConfig {
    return { ...this.config };
  }

  setConfig(o: Partial<FrameConfig>): FrameConfig {
    if (typeof o.minFrameSize === 'number' && o.minFrameSize > 0 && o.minFrameSize < 1) this.config.minFrameSize = o.minFrameSize;
    if (typeof o.maxFrameSize === 'number' && o.maxFrameSize > 0 && o.maxFrameSize <= 1) this.config.maxFrameSize = o.maxFrameSize;
    if (typeof o.controlSmoothAlpha === 'number' && o.controlSmoothAlpha >= 0.05 && o.controlSmoothAlpha <= 1) this.config.controlSmoothAlpha = o.controlSmoothAlpha;
    if (this.config.minFrameSize > this.config.maxFrameSize) this.config.maxFrameSize = this.config.minFrameSize;
    return this.getConfig();
  }

  createController(): FrameController {
    return {
      left: null,
      right: null,
      frame: null,
      lastActiveTime: -Infinity,
      state: FRAME_STATE.NONE,
    };
  }

  // Titik kontrol satu tangan (normalized) = midpoint thumb tip & index tip.
  static controlPoint(hand: Vec3[] | null): Vec2 | null {
    if (!hand || !hand[Frame.THUMB_TIP] || !hand[Frame.INDEX_TIP]) return null;
    return {
      x: (hand[Frame.THUMB_TIP].x + hand[Frame.INDEX_TIP].x) / 2,
      y: (hand[Frame.THUMB_TIP].y + hand[Frame.INDEX_TIP].y) / 2,
    };
  }

  // Smoothing EMA pada titik kontrol (alpha 0.3–0.5 per spec).
  private lerpPt(prev: Vec2 | null, next: Vec2): Vec2 {
    if (!prev) return { x: next.x, y: next.y };
    const a = this.config.controlSmoothAlpha;
    return { x: prev.x + (next.x - prev.x) * a, y: prev.y + (next.y - prev.y) * a };
  }

  // leftPx/rightPx: pinch point kiri & kanan dalam display px (sudah dari
  // normalized intrinsic → display). Hanya aktif saat KEDUA tangan pinch.
  update(
    controller: FrameController,
    leftPx: Vec2 | null,
    rightPx: Vec2 | null,
    bothPinching: boolean,
    dispW: number,
    dispH: number,
    now: number
  ): FrameResult {
    const cfg = this.config;
    const cap = Math.min(dispW, dispH);
    const minSize = cfg.minFrameSize * cap;
    const maxSize = Math.min(cfg.maxFrameSize * cap, cap);

    // 1) Smoothing posisi kontrol (EMA).
    if (leftPx) controller.left = this.lerpPt(controller.left, leftPx);
    if (rightPx) controller.right = this.lerpPt(controller.right, rightPx);

    // 2) Frame HANYA saat KEDUA tangan pinch DAN kedua titik kontrol ada.
    //    Di luar itu frame benar-benar tidak ada (tidak dirender).
    //    Frame berbentuk KOTAK 1:1: sisi = jarak antara kedua pinch point
    //    (makin dijauhkan → makin besar), berpusat di titik tengahnya.
    if (bothPinching && controller.left && controller.right) {
      const l = controller.left;
      const r = controller.right;

      const cxRaw = (l.x + r.x) / 2;
      const cyRaw = (l.y + r.y) / 2;
      const sideRaw = clamp(Math.hypot(r.x - l.x, r.y - l.y), minSize, maxSize);

      // Clamp posisi agar frame tetap di dalam kamera.
      const x = clamp(cxRaw - sideRaw / 2, 0, Math.max(0, dispW - sideRaw));
      const y = clamp(cyRaw - sideRaw / 2, 0, Math.max(0, dispH - sideRaw));

      controller.frame = { x, y, width: sideRaw, height: sideRaw };
      controller.lastActiveTime = now;
      controller.state = FRAME_STATE.FRAME_ACTIVE;
    } else {
      controller.frame = null;
      controller.state = FRAME_STATE.NONE;
    }

    const f = controller.frame;
    const frame: FrameRect | null = f
      ? {
          cx: f.x + f.width / 2,
          cy: f.y + f.height / 2,
          size: Math.min(f.width, f.height),
          x: f.x,
          y: f.y,
          width: f.width,
          height: f.height,
          isValid: f.width >= minSize - 0.5 && f.height >= minSize - 0.5,
        }
      : null;

    return {
      state: controller.state,
      frame,
      cx: f ? f.x + f.width / 2 : null,
      cy: f ? f.y + f.height / 2 : null,
      size: f ? Math.min(f.width, f.height) : 0,
    };
  }

  // Cover-mapping (video intrinsic ↔ display CSS, object-fit: cover).
  static coverParams(displayW: number, displayH: number, videoW: number, videoH: number): {
    scale: number;
    offsetX: number;
    offsetY: number;
    shownW: number;
    shownH: number;
  } {
    const scale = Math.max(displayW / videoW, displayH / videoH);
    const shownW = videoW * scale;
    const shownH = videoH * scale;
    const offsetX = (displayW - shownW) / 2;
    const offsetY = (displayH - shownH) / 2;
    return { scale, offsetX, offsetY, shownW, shownH };
  }

  // Titik normalized video-intrinsic → koordinat display px
  // (memperhitungkan object-fit: cover antara video & container).
  static intrinsicToDisplay(nx: number, ny: number, displayW: number, displayH: number, videoW: number, videoH: number): Vec2 {
    const { offsetX, offsetY, shownW, shownH } = Frame.coverParams(displayW, displayH, videoW, videoH);
    return { x: offsetX + nx * shownW, y: offsetY + ny * shownH };
  }

  // Frame display px → intrinsic video pixel (untuk snapshot/crop).
  static displayToIntrinsicCover(
    frame: { x: number; y: number; width: number; height: number },
    displayW: number,
    displayH: number,
    videoW: number,
    videoH: number
  ): { x: number; y: number; width: number; height: number } {
    if (displayW <= 0 || displayH <= 0 || videoW <= 0 || videoH <= 0) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    const { scale, offsetX, offsetY } = Frame.coverParams(displayW, displayH, videoW, videoH);

    let x = (frame.x - offsetX) / scale;
    let y = (frame.y - offsetY) / scale;
    let w = frame.width / scale;
    let h = frame.height / scale;

    x = clamp(x, 0, videoW);
    y = clamp(y, 0, videoH);
    w = Math.max(0, clamp(w, 0, videoW - x));
    h = Math.max(0, clamp(h, 0, videoH - y));
    return { x, y, width: w, height: h };
  }
}
