'use client';

import HandOverlay from './HandOverlay';
import FrameOverlay from './FrameOverlay';
import StatusOverlay from './StatusOverlay';

interface Props {
  videoRef: React.Ref<HTMLVideoElement>;
  handCanvasRef: React.Ref<HTMLCanvasElement>;
  frameCanvasRef: React.Ref<HTMLCanvasElement>;
  status: string;
  debugVisible: boolean;
  debugOutputRef: React.Ref<HTMLPreElement>;
  countdownRemaining: number;
}

// Tampilan kamera: video + canvas overlay (hand & frame) + status.
// Semua elemen DOM diserahkan ke VisionEngine via ref untuk digambar
// langsung di canvas (high-frequency loop di luar React).
export default function CameraView({
  videoRef,
  handCanvasRef,
  frameCanvasRef,
  status,
  debugVisible,
  debugOutputRef,
  countdownRemaining,
}: Props) {
  const countdownSec = Math.ceil(countdownRemaining / 1000);
  return (
    <section className="screen screen-camera" aria-label="Kamera">
      <div className="camera-area">
        <div className="camera-container">
          <video ref={videoRef} autoPlay playsInline muted aria-label="Pratinjau kamera" />
          <HandOverlay ref={handCanvasRef} width={0} height={0} />
          <FrameOverlay ref={frameCanvasRef} width={0} height={0} />
          {countdownRemaining > 0 && (
            <div className="countdown-overlay" aria-hidden="true">
              <span className="countdown-overlay__num">{countdownSec}</span>
              <span className="countdown-overlay__label">Bersiap</span>
            </div>
          )}
          <StatusOverlay
            text={status}
            debugVisible={debugVisible}
            debugOutputRef={debugOutputRef}
          />
        </div>
      </div>
    </section>
  );
}
