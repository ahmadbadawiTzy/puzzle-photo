import type { Vec3 } from '../utils/Utils';
import { distance } from '../utils/Utils';

export interface GestureResult {
  leftPinching: boolean;
  rightPinching: boolean;
  bothPinching: boolean;
  leftPinchingRaw: boolean;
  rightPinchingRaw: boolean;
  leftRatio: number;
  rightRatio: number;
  captureRequested: boolean;
  inCooldown: boolean;
  cooldownRemainingMs: number;
}

export interface GestureConfig {
  pinchThreshold: number;
  cooldownMs: number;
}

interface DebouncedPinch {
  official: boolean;
  candidate: boolean;
  count: number;
}

// ============================================================
// SECTION 1 — PINCH DETECTION PER TANGAN
// ------------------------------------------------------------
//   pinchDistanceRaw = distance(thumbTip[4], indexTip[8])
//   handSize         = distance(wrist[0], middleMcp[9])
//   pinchRatio       = pinchDistanceRaw / handSize
//   isPinching(hand) = pinchRatio < PINCH_THRESHOLD
//
// Normalisasi terhadap handSize WAJIB — threshold tetap konsisten walau
// tangan mendekat/menjauh dari kamera (ukuran tangan di layar berubah).
//
// Debounce ringan: kondisi isPinching baru "resmi" berubah (baik jadi true
// maupun false) setelah konsisten selama DEBOUNCE_FRAMES frame berturut-
// turut, supaya tidak flicker akibat noise deteksi satu frame.
// ============================================================
export class Gesture {
  static readonly THUMB_TIP = 4;
  static readonly INDEX_TIP = 8;
  static readonly WRIST = 0;
  static readonly MIDDLE_MCP = 9;

  // Ambang pinch — KONSTANTA yang mudah diubah untuk kalibrasi ulang.
  // Nilai awal 0.4 (rasio distance(thumb,index)/handSize di bawah 0.4 = pinch).
  static readonly PINCH_THRESHOLD = 0.4;

  // Jumlah frame berturut-turut yang konsisten sebelum kondisi pinch
  // dianggap "resmi" berubah (true↔false). 2–3 frame disarankan.
  static readonly DEBOUNCE_FRAMES = 2;

  static readonly NEAR_RATIO = 0.38;

  static readonly DEFAULT_CONFIG: GestureConfig = {
    pinchThreshold: Gesture.PINCH_THRESHOLD,
    cooldownMs: 3000,
  };

  private pinchThreshold = Gesture.DEFAULT_CONFIG.pinchThreshold;
  private cooldownMs = Gesture.DEFAULT_CONFIG.cooldownMs;

  private left: DebouncedPinch = { official: false, candidate: false, count: 0 };
  private right: DebouncedPinch = { official: false, candidate: false, count: 0 };
  private prevBoth = false;
  private cooldownUntil = 0;

  getConfig(): GestureConfig {
    return {
      pinchThreshold: this.pinchThreshold,
      cooldownMs: this.cooldownMs,
    };
  }

  setConfig(o: Partial<GestureConfig>): GestureConfig {
    if (typeof o.pinchThreshold === 'number' && o.pinchThreshold > 0 && o.pinchThreshold < 1) {
      this.pinchThreshold = o.pinchThreshold;
    }
    if (typeof o.cooldownMs === 'number' && o.cooldownMs >= 0 && o.cooldownMs <= 10000) {
      this.cooldownMs = o.cooldownMs;
    }
    return this.getConfig();
  }

  reset(): void {
    this.left = { official: false, candidate: false, count: 0 };
    this.right = { official: false, candidate: false, count: 0 };
    this.prevBoth = false;
    this.cooldownUntil = 0;
  }

  // Reset deteksi tapi PERTAHANKAN cooldown (SECTION 4): dipakai saat
  // "Ambil Ulang"/"Main Lagi" dalam window 3 detik agar tidak terjadi
  // capture ganda. Cooldown habis dengan berjalannya waktu.
  resetDetection(): void {
    this.left = { official: false, candidate: false, count: 0 };
    this.right = { official: false, candidate: false, count: 0 };
    this.prevBoth = false;
  }

  // Label handedness di-flip karena video di-mirror: real hand kiri tetap "Left".
  static handednessLabel(handedness: unknown[], index: number): string {
    const arr = handedness && handedness[index];
    const cat: any = Array.isArray(arr) ? arr[0] || arr : arr;
    if (!cat) return '';
    const label = cat.categoryName !== undefined ? cat.categoryName : cat.label || '';
    return label ? (label === 'Left' ? 'Right' : 'Left') : '';
  }

  // Pisahkan tangan kiri/kanan.
  static splitHands(hands: Vec3[][] | null, handedness: unknown[]): { left: Vec3[] | null; right: Vec3[] | null } {
    let left: Vec3[] | null = null;
    let right: Vec3[] | null = null;
    if (Array.isArray(hands)) {
      for (let i = 0; i < hands.length; i++) {
        const flipped = Gesture.handednessLabel(handedness, i);
        if (flipped === 'Left') left = hands[i];
        else if (flipped === 'Right') right = hands[i];
      }
    }
    return { left, right };
  }

  // pinchRatio = distance(thumbTip, indexTip) / distance(wrist, middleMcp),
  // dinormalisasi terhadap ukuran tangan. Konsisten walau tangan dekat/jauh.
  static pinchRatioOf(hand: Vec3[] | null): number {
    if (!hand || hand.length < 10) return Infinity;
    const thumb = hand[Gesture.THUMB_TIP];
    const index = hand[Gesture.INDEX_TIP];
    const wrist = hand[Gesture.WRIST];
    const mcp = hand[Gesture.MIDDLE_MCP];
    if (!thumb || !index || !wrist || !mcp) return Infinity;
    const size = distance(wrist, mcp);
    if (size <= 0) return Infinity;
    return distance(thumb, index) / size;
  }

  // TRUE bila jempol+telunjuk tangan ini berdekatan (rasio < PINCH_THRESHOLD).
  isPinching(hand: Vec3[] | null): boolean {
    return Gesture.pinchRatioOf(hand) < this.pinchThreshold;
  }

  // Debounce 2-3 frame: keadaan baru "resmi" setelah DEBOUNCE_FRAMES frame
  // berurutan yang konsisten. Berlaku untuk arah true→false maupun false→true.
  private debounce(raw: boolean, prev: DebouncedPinch): DebouncedPinch {
    let candidate = prev.candidate;
    let count = prev.count;
    if (raw === candidate) {
      count += 1;
    } else {
      candidate = raw;
      count = 1;
    }
    const official = count >= Gesture.DEBOUNCE_FRAMES ? candidate : prev.official;
    return { candidate, count, official };
  }

  // result = { landmarks, handedness }. now = ms monotonic.
  update(result: { landmarks: Vec3[][]; handedness: unknown[] }, now = Date.now()): GestureResult {
    const { left: leftHand, right: rightHand } = Gesture.splitHands(result.landmarks, result.handedness);

    const lRaw = Gesture.pinchRatioOf(leftHand) < this.pinchThreshold;
    const rRaw = Gesture.pinchRatioOf(rightHand) < this.pinchThreshold;

    this.left = this.debounce(lRaw, this.left);
    this.right = this.debounce(rRaw, this.right);

    const both = this.left.official && this.right.official;
    const cooldownActive = now < this.cooldownUntil;

    // Edge BOTH_PINCH → RELEASE: cukup SALAH SATU tangan berhenti pinch.
    const releaseEdge = this.prevBoth && !both;
    this.prevBoth = both;

    const captureRequested = releaseEdge && !cooldownActive;

    return {
      leftPinching: this.left.official,
      rightPinching: this.right.official,
      bothPinching: both,
      leftPinchingRaw: lRaw,
      rightPinchingRaw: rRaw,
      leftRatio: Gesture.pinchRatioOf(leftHand),
      rightRatio: Gesture.pinchRatioOf(rightHand),
      captureRequested,
      inCooldown: cooldownActive,
      cooldownRemainingMs: Math.max(0, this.cooldownUntil - now),
    };
  }

  startCooldown(now = Date.now()): void {
    this.cooldownUntil = now + this.cooldownMs;
  }

  getCooldown(now = Date.now()): { inCooldown: boolean; cooldownRemainingMs: number } {
    return {
      inCooldown: now < this.cooldownUntil,
      cooldownRemainingMs: Math.max(0, this.cooldownUntil - now),
    };
  }
}
