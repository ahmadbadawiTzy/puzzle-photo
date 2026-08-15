'use client';

import { forwardRef } from 'react';

interface Props {
  width: number;
  height: number;
}

// Canvas overlay untuk frame foto persegi (dan kotak debug).
// Digambar langsung oleh VisionEngine via rAF — tidak re-render per frame.
const FrameOverlay = forwardRef<HTMLCanvasElement, Props>(function FrameOverlay({ width, height }, ref) {
  return <canvas ref={ref} className="frame-overlay" width={width} height={height} aria-hidden="true" />;
});

export default FrameOverlay;
