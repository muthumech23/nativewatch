/** Downscale an image source to a JPEG blob (for upload) and a small thumbnail data URL (for the log). */
export async function prepareImage(
  source: Blob | HTMLVideoElement,
  maxSide = 1280,
): Promise<{ blob: Blob; preview: string; thumbnail: string }> {
  let width: number;
  let height: number;
  let drawable: CanvasImageSource;
  let bitmapUrl: string | undefined;

  if (source instanceof HTMLVideoElement) {
    width = source.videoWidth;
    height = source.videoHeight;
    drawable = source;
  } else {
    bitmapUrl = URL.createObjectURL(source);
    const img = await loadImage(bitmapUrl);
    width = img.naturalWidth;
    height = img.naturalHeight;
    drawable = img;
  }

  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(drawable, 0, 0, canvas.width, canvas.height);
  const preview = canvas.toDataURL('image/jpeg', 0.85);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), 'image/jpeg', 0.85),
  );

  const t = document.createElement('canvas');
  const tScale = 160 / Math.max(canvas.width, canvas.height);
  t.width = Math.round(canvas.width * tScale);
  t.height = Math.round(canvas.height * tScale);
  t.getContext('2d')?.drawImage(canvas, 0, 0, t.width, t.height);
  const thumbnail = t.toDataURL('image/jpeg', 0.7);

  if (bitmapUrl) URL.revokeObjectURL(bitmapUrl);
  return { blob, preview, thumbnail };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read image'));
    img.src = src;
  });
}
