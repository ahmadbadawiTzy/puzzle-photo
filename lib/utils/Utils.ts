export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 extends Vec2 {
  z: number;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

export const ema = (prev: number | null | undefined, next: number, alpha = 0.4): number =>
  prev == null ? next : prev * (1 - alpha) + next * alpha;

export const fisherYates = <T>(arr: readonly T[]): T[] => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const clone = <T>(obj: T): T => JSON.parse(JSON.stringify(obj)) as T;

export const Utils = {
  clamp,
  ema,
  distance,
  fisherYates,
  clone,
};
