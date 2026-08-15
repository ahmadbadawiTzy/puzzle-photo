'use client';

interface Props {
  text: string;
  debugVisible: boolean;
  debugOutputRef: React.Ref<HTMLPreElement>;
}

// Status pill di bawah kamera + HUD debug (teks debug ditulis langsung ke DOM
// via ref oleh VisionEngine, tanpa re-render per frame).
export default function StatusOverlay({ text, debugVisible, debugOutputRef }: Props) {
  return (
    <>
      <div className="camera-status" role="status" aria-live="polite">
        {text}
      </div>
      <div className="debug-hud" hidden={!debugVisible}>
        <pre ref={debugOutputRef} className="debug-output" aria-hidden="true" />
      </div>
    </>
  );
}
