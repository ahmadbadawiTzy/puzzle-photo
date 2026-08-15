'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { VisionEngine } from '@/lib/engine/VisionEngine';
import { Puzzle } from '@/lib/puzzle/Puzzle';
import type { PuzzleBoard as Board } from '@/lib/puzzle/Puzzle';
import { Photo } from '@/lib/photo/Photo';
import CameraView from '@/components/CameraView';
import GalleryPanel, { type GalleryItem } from '@/components/GalleryPanel';
import PuzzleBoard from '@/components/PuzzleBoard';
import DownloadButton from '@/components/DownloadButton';
import ErrorBanner from '@/components/ErrorBanner';

type Mode = 'camera' | 'puzzle' | 'solved';

export default function Page() {
  const [mode, setMode] = useState<Mode>('camera');
  const [status, setStatus] = useState('Memulai kamera…');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [debugVisible, setDebugVisible] = useState(false);
  const [savedPhoto, setSavedPhoto] = useState<Blob | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<HTMLCanvasElement | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [previewItem, setPreviewItem] = useState<GalleryItem | null>(null);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(true);
  const gallerySavedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const debugOutputRef = useRef<HTMLPreElement | null>(null);

  const engineRef = useRef<VisionEngine | null>(null);
  const photoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoUrlRef = useRef<string | null>(null);
  const savedPhotoRef = useRef<Blob | null>(null);

  // SECTION 3 (poin 4): hasil crop disimpan sebagai Captured Photo (canvas)
  // di state aplikasi. JANGAN buat Blob di titik ini — tampilan memakai
  // dataURL dari canvas. Blob untuk download baru dibuat di SECTION 6 (solved).
  const startPuzzle = useCallback((canvas: HTMLCanvasElement) => {
    photoCanvasRef.current = canvas;
    setCapturedPhoto(canvas);

    const url = canvas.toDataURL('image/jpeg', 0.92);
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = url;
    setPhotoUrl(url);

    // JANGAN simpan ke galeri di sini — foto baru masuk galeri SETELAH
    // puzzle-nya selesai disusun (lihat effect deteksi solved). Puzzle yang
    // dibatalkan ("Ambil Ulang") tidak tersimpan di galeri.

    try {
      const pieces = Puzzle.generatePieces(canvas);
      const shuffled = Puzzle.shufflePieces(pieces);
      setBoard(Puzzle.piecesToBoard(shuffled));
      setMode('puzzle');
      engineRef.current?.pause(); // Puzzle aktif → CV loop tidak perlu berjalan.
    } catch {
      setError('Gagal membuat puzzle. Ambil ulang.');
    }
  }, []);

  const clearPhoto = useCallback(() => {
    photoCanvasRef.current = null;
    gallerySavedCanvasRef.current = null;
    setCapturedPhoto(null);
    savedPhotoRef.current = null;
    setSavedPhoto(null);
    if (photoUrlRef.current) {
      URL.revokeObjectURL(photoUrlRef.current);
      photoUrlRef.current = null;
    }
    setPhotoUrl(null);
  }, []);

  // Inisialisasi engine sekali (client-only).
  useEffect(() => {
    const video = videoRef.current;
    const hand = handCanvasRef.current;
    const frame = frameCanvasRef.current;
    if (!video || !hand || !frame) return;

    const engine = new VisionEngine(video, hand, frame, {
      onStatus: (t) => setStatus(t),
      onCapture: (canvas) => {
        setError(null);
        startPuzzle(canvas);
      },
      onError: (msg) => setError(msg),
      onDebug: (text) => {
        if (debugOutputRef.current) debugOutputRef.current.textContent = text;
      },
      onDebugVisible: (v) => setDebugVisible(v),
      onCountdown: (ms) => setCountdownRemaining(ms),
    });

    engineRef.current = engine;
    engine.debug = new URLSearchParams(window.location.search).get('debug') === '1' || new URLSearchParams(window.location.search).get('debugbox') === '1';
    engine.debugBox = engine.debug;
    setDebugVisible(engine.debug);
    engine.start();

    return () => {
      engine.stop();
      engineRef.current = null;
      clearPhoto();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard: D toggles debug HUD.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'd' && e.key !== 'D') return;
      const engine = engineRef.current;
      if (!engine) return;
      engine.debug = !engine.debug;
      engine.debugBox = engine.debug;
      setDebugVisible(engine.debug);
      if (!engine.debug && debugOutputRef.current) debugOutputRef.current.textContent = '';
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleRetake = useCallback(() => {
    clearPhoto();
    setBoard(null);
    setError(null);
    const engine = engineRef.current;
    if (engine) engine.retake();
    setMode('camera');
    setStatus('Atur frame — lepaskan untuk foto');
  }, [clearPhoto]);

  const handleDownload = useCallback(() => {
    if (!savedPhoto) {
      setError('Foto belum tersimpan. Tunggu sebentar, lalu coba lagi.');
      return;
    }
    // SECTION 6: download MANUAL — hanya dari Blob yang sudah auto-save saat
    // solved. Tidak ada a.click() otomatis dari sistem.
    Photo.exportBlob(savedPhoto, {
      format: 'jpeg',
      filename: `puzzlephoto-${Date.now()}.jpg`,
    });
  }, [savedPhoto]);

  const handleSwap = useCallback((indexA: number, indexB: number) => {
    setBoard((prev) => {
      if (!prev) return prev;
      return Puzzle.swapPieces(prev, indexA, indexB);
    });
  }, []);

  const handleDeleteGalleryItem = useCallback((id: string) => {
    setGallery((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Unduh foto dari galeri: Blob dibuat dari canvas item saat tombol ditekan.
  const handleDownloadGalleryItem = useCallback((item: GalleryItem) => {
    item.canvas.toBlob((blob) => {
      if (!blob) return;
      Photo.exportBlob(blob, {
        format: 'jpeg',
        filename: `puzzlephoto-${Date.now()}.jpg`,
      });
    }, 'image/jpeg', 0.92);
  }, []);

  // Deteksi selesai berdasarkan board terbaru. Foto masuk galeri HANYA saat
  // puzzle benar-benar selesai — puzzle yang dibatalkan tidak tersimpan.
  useEffect(() => {
    if (mode === 'puzzle' && board && Puzzle.isSolved(board)) {
      const canvas = photoCanvasRef.current;
      if (canvas && gallerySavedCanvasRef.current !== canvas) {
        const url = canvas.toDataURL('image/jpeg', 0.92);
        gallerySavedCanvasRef.current = canvas;
        setGallery((prev) => [{ id: `photo-${Date.now()}`, url, canvas }, ...prev]);
      }
      setMode('solved');
    }
  }, [board, mode]);

  // POIN 6: saat puzzle selesai, simpan otomatis Blob foto asli ke state
  // (dipakai download tanpa regenerasi dari canvas).
  useEffect(() => {
    if (mode !== 'solved') return;
    const canvas = photoCanvasRef.current;
    if (!canvas || savedPhotoRef.current) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      savedPhotoRef.current = blob;
      setSavedPhoto(blob);
    }, 'image/jpeg', 0.92);
  }, [mode]);

  const handleRestart = useCallback(() => {
    clearPhoto();
    setBoard(null);
    setError(null);
    const engine = engineRef.current;
    if (engine) engine.resume();
    setMode('camera');
    setStatus('Deteksi kedua tangan');
  }, [clearPhoto]);

  const handleRetry = useCallback(() => {
    setError(null);
    engineRef.current?.retry();
  }, []);

  const correct = board ? Puzzle.countCorrect(board) : 0;
  const photoAspect = capturedPhoto ? capturedPhoto.width / capturedPhoto.height : 1;

  return (
    <main className="app">
      {/* Layar kamera SELALU ter-mount (hanya disembunyikan saat mode lain).
          Ini mencegah elemen <video> + stream dihancurkan setelah memotret,
          sehingga kamera tidak hitam saat "Ambil Ulang"/"Main Lagi". */}
      <div className={`screen camera-layout${mode === 'camera' ? '' : ' is-hidden'}`}>
        <CameraView
          videoRef={videoRef}
          handCanvasRef={handCanvasRef}
          frameCanvasRef={frameCanvasRef}
          status={status}
          debugVisible={debugVisible}
          debugOutputRef={debugOutputRef}
          countdownRemaining={countdownRemaining}
        />
        <button
          type="button"
          className={`gallery-toggle${galleryOpen ? ' is-open' : ''}`}
          onClick={() => setGalleryOpen((v) => !v)}
          aria-label={galleryOpen ? 'Sembunyikan galeri' : 'Tampilkan galeri'}
        >
          {galleryOpen ? '›' : '‹'}
        </button>
        <div className={`gallery-wrapper${galleryOpen ? '' : ' is-closed'}`}>
          <GalleryPanel
            items={gallery}
            onPreview={setPreviewItem}
            onDownload={handleDownloadGalleryItem}
            onDelete={handleDeleteGalleryItem}
          />
        </div>
      </div>

      {previewItem && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto"
          onClick={() => setPreviewItem(null)}
        >
          <img src={previewItem.url} alt="Pratinjau foto" />
          <button type="button" className="gallery-lightbox__close" onClick={() => setPreviewItem(null)}>
            Tutup
          </button>
        </div>
      )}

      {mode === 'puzzle' && board && photoUrl && (
        <section className="screen screen-puzzle" aria-label="Susun puzzle">
          <h1 className="screen-title">Susun Foto</h1>
          <div className="puzzle-layout">
            <div className="puzzle-main">
              <p className="instruction">Susun potongan foto ke posisi yang benar.</p>
              <div className="progress">
                {correct}/{board.length} benar
              </div>
              <PuzzleBoard
                board={board}
                rows={Puzzle.GRID_ROWS}
                cols={Puzzle.GRID_COLS}
                imageUrl={photoUrl}
                imageAspect={photoAspect}
                onSwap={handleSwap}
              />
              <div className="puzzle-actions">
                <button type="button" className="btn btn--secondary" onClick={handleRetake}>
                  Ambil Ulang
                </button>
              </div>
              <p className="hint">Seret potongan untuk menukar posisinya.</p>
            </div>
            <aside className="side-preview" aria-label="Referensi foto asli">
              <img src={photoUrl} alt="Referensi foto asli" />
            </aside>
          </div>
        </section>
      )}

      {mode === 'solved' && photoUrl && (
        <section className="screen screen-success" aria-label="Puzzle selesai">
          <div className="success-layout">
            <div className="success-main">
              <h1 className="screen-title">Puzzle Selesai</h1>
              <p className="instruction">Foto hasil puzzle-mu siap diunduh.</p>
              <div className="success-actions">
                <DownloadButton onClick={handleDownload} variant="primary">
                  Download Foto
                </DownloadButton>
                <button type="button" className="btn btn--secondary" onClick={handleRestart}>
                  Main Lagi
                </button>
              </div>
            </div>
            <aside className="side-preview" aria-label="Foto hasil">
              <img className="success-photo" src={photoUrl} alt="Hasil puzzle" />
            </aside>
          </div>
        </section>
      )}

      <ErrorBanner message={error} onRetry={handleRetry} />
    </main>
  );
}
