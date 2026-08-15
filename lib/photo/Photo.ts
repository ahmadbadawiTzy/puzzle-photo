export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Capture, crop via Canvas, snapshot, export/download. Format-agnostik (jpeg/png).
export class Photo {
  static snapshotVideo(video: HTMLVideoElement): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = video.videoWidth || 1280;
    c.height = video.videoHeight || 720;
    const ctx = c.getContext('2d');
    if (ctx) ctx.drawImage(video, 0, 0, c.width, c.height);
    return c;
  }

  // Ambil potongan rect (intrinsic) dari snapshot; bounds-check + clamp.
  static cropCanvas(source: HTMLCanvasElement, rect: CropRect): HTMLCanvasElement {
    const W = source.width;
    const H = source.height;

    const x = Math.max(0, Math.min(W - 1, Math.round(rect.x)));
    const y = Math.max(0, Math.min(H - 1, Math.round(rect.y)));
    const w = Math.max(1, Math.min(W - x, Math.round(rect.width)));
    const h = Math.max(1, Math.min(H - y, Math.round(rect.height)));

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (ctx) ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
    return out;
  }

  // Jadikan crop square 1:1 (ambil dimensi terkecil, pusatkan sisanya).
  static squareRect(rect: CropRect): CropRect {
    const size = Math.min(rect.width, rect.height);
    const dx = Math.max(0, (rect.width - size) / 2);
    const dy = Math.max(0, (rect.height - size) / 2);
    return { x: rect.x + dx, y: rect.y + dy, width: size, height: size };
  }

  // Flip horizontal karena video di-mirror → hasil sesuai preview user.
  static flipHorizontal(canvas: HTMLCanvasElement): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.translate(out.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(canvas, 0, 0);
    }
    return out;
  }

  // SECTION 6 — download MANUAL dari Blob yang sudah tersimpan di state.
  // Hanya dipanggil saat user menekan tombol Download (bukan otomatis).
  // Parameter `format` (default 'jpeg') sengaja di-expose supaya menambah
  // opsi PNG nanti tidak perlu refactor besar.
  static exportBlob(
    blob: Blob,
    {
      format = 'jpeg',
      filename = `puzzlephoto-${Date.now()}.jpg`,
    }: { format?: 'jpeg' | 'png'; filename?: string } = {}
  ): void {
    const mime = format === 'png' ? 'image/png' : blob.type || 'image/jpeg';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
