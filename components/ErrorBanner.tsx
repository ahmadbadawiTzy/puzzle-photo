'use client';

interface Props {
  message: string | null;
  onRetry?: () => void;
}

// Banner error global (kamera ditolak, model gagal, capture gagal, dst).
export default function ErrorBanner({ message, onRetry }: Props) {
  if (!message) return null;
  return (
    <div className="error-banner" role="alert">
      <p className="error-message">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn--danger" onClick={onRetry}>
          Coba Lagi
        </button>
      )}
    </div>
  );
}
