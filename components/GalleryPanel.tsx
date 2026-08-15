'use client';

export interface GalleryItem {
  id: string;
  url: string;
  canvas: HTMLCanvasElement;
}

interface Props {
  items: GalleryItem[];
  onPreview: (item: GalleryItem) => void;
  onDownload: (item: GalleryItem) => void;
  onDelete: (id: string) => void;
}

// Panel kanan: galeri foto hasil capture, vertikal, terbaru di atas.
export default function GalleryPanel({ items, onPreview, onDownload, onDelete }: Props) {
  return (
    <aside className="gallery-panel" aria-label="Galeri foto">
      <h2 className="gallery-panel__title">Foto</h2>
      {items.length === 0 ? (
        <div className="gallery-panel__empty">Belum ada foto</div>
      ) : (
        <div className="gallery-panel__list">
          {items.map((item) => (
            <figure className="gallery-item" key={item.id}>
              <img className="gallery-item__img" src={item.url} alt="Hasil tangkapan" />
              <div className="gallery-item__actions">
                <button type="button" className="gallery-item__btn" onClick={() => onPreview(item)}>
                  Lihat
                </button>
                <button type="button" className="gallery-item__btn" onClick={() => onDownload(item)}>
                  Unduh
                </button>
                <button
                  type="button"
                  className="gallery-item__btn gallery-item__btn--danger"
                  onClick={() => onDelete(item.id)}
                >
                  Hapus
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}
    </aside>
  );
}
