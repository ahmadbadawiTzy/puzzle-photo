import type { Vec2 } from '../utils/Utils';
import { FRAME_STATE } from '../frame/Frame';
import type { FrameRect } from '../frame/Frame';

export interface HandData {
  label: string;
  points: Vec2[];
  pinch: boolean;
  ratio: number;
  near: boolean;
}

// Koneksi MediaPipe standar (21 landmark).
export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],        // thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // index
  [5, 9], [9, 10], [10, 11], [11, 12],   // middle
  [9, 13], [13, 14], [14, 15], [15, 16], // ring
  [13, 17], [17, 18], [18, 19], [19, 20], // pinky
  [0, 17],                               // palm
];

export const drawHands = (ctx: CanvasRenderingContext2D, hands: HandData[]): void => {
  for (const hand of hands) {
    const pts = hand.points;
    const near = hand.near;
    const pinching = hand.pinch;

    const trace = (strokeStyle: string, lineWidth: number) => {
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = pts[a];
        const pb = pts[b];
        if (!pa || !pb) continue;
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };
    trace('rgba(0,0,0,0.45)', 3);
    trace('rgba(255,255,255,0.9)', 1.5);

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const isPinchPoint = i === 4 || i === 8; // thumb tip & index tip
      let r = 2.5;
      if (near && isPinchPoint) r = 4;
      if (pinching && isPinchPoint) r = 5;

      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      if (isPinchPoint && (near || pinching)) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
        ctx.strokeStyle = pinching ? '#ffffff' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = pinching ? 2.5 : 1.5;
        ctx.stroke();
      }
    }
  }
};

export const drawFrame = (ctx: CanvasRenderingContext2D, frame: FrameRect, state: string): void => {
  const x = frame.x;
  const y = frame.y;
  const fw = frame.width;
  const fh = frame.height;

  const active = state === FRAME_STATE.FRAME_ACTIVE;
  const lineColor = active ? '#ffffff' : 'rgba(255,255,255,0.4)';

  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, fw, fh);

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.5;
  if (!active && typeof ctx.setLineDash === 'function') ctx.setLineDash([8, 6]);
  ctx.strokeRect(x, y, fw, fh);
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

  if (active) {
    const r = 3;
    const corners: Array<[number, number]> = [
      [x, y],
      [x + fw, y],
      [x, y + fh],
      [x + fw, y + fh],
    ];
    for (const [px, py] of corners) {
      ctx.beginPath();
      ctx.arc(px, py, r + 1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
};

// Square statis di tengah frame (mode debug: ?debugbox=1 / ?debug=1).
export const drawDebugBox = (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
  const centerX = w / 2;
  const centerY = h / 2;
  const minDim = Math.min(w, h);
  const half = minDim * 0.25;
  ctx.beginPath();
  ctx.rect(centerX - half, centerY - half, half * 2, half * 2);
  ctx.strokeStyle = 'rgba(0,255,255,0.85)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
};

export interface OverlayDrawInput {
  hands: HandData[];
  frame: FrameRect | null;
  state: string;
  debugBox: boolean;
  w: number;
  h: number;
}

// Gambar overlay ke dua canvas terpisah: tangan (hand) dan frame (frame).
// Sebelumnya beri dimensi canvas bila berubah (hindari re-alloc tiap frame).
export const drawOverlay = (handCtx: CanvasRenderingContext2D, frameCtx: CanvasRenderingContext2D, input: OverlayDrawInput): void => {
  const { hands, frame, state, debugBox, w, h } = input;

  if (frameCtx.canvas.width !== w) frameCtx.canvas.width = w;
  if (frameCtx.canvas.height !== h) frameCtx.canvas.height = h;
  if (handCtx.canvas.width !== w) handCtx.canvas.width = w;
  if (handCtx.canvas.height !== h) handCtx.canvas.height = h;

  handCtx.clearRect(0, 0, w, h);
  frameCtx.clearRect(0, 0, w, h);

  if (debugBox) drawDebugBox(frameCtx, w, h);
  if (hands.length) drawHands(handCtx, hands);
  if (frame && frame.isValid) drawFrame(frameCtx, frame, state);
};
