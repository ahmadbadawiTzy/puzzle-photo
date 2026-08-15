'use client';

import { forwardRef } from 'react';

interface Props {
  width: number;
  height: number;
}

// Canvas overlay untuk landmark tangan (21 per tangan + koneksi).
// Gambar dilakukan langsung ke canvas oleh VisionEngine via rAF —
// komponen ini TIDAK re-render per frame.
const HandOverlay = forwardRef<HTMLCanvasElement, Props>(function HandOverlay({ width, height }, ref) {
  return <canvas ref={ref} className="hand-overlay" width={width} height={height} aria-hidden="true" />;
});

export default HandOverlay;
