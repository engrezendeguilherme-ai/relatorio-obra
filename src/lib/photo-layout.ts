import type { PiecePhoto, PhotoShape } from './report-model';
/** Fit the entire photo inside the available space without cropping or stretching. */
export function fitPhoto(width: number, height: number, maxWidth: number, maxHeight: number) {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const scale = Math.min(maxWidth / w, maxHeight / h);
  return { width: w * scale, height: h * scale };
}

/** Decode the displayed image, including phone orientation, rather than trusting old metadata. */
export async function photoDimensions(data: string): Promise<{ width: number; height: number }> {
  const img = new Image();
  img.src = data;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) throw new Error('Não foi possível identificar o formato da foto.');
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/** Rotate normalized markings with the pixels, keeping their identity and captions. */
export function rotatePhotoShape(shape: PhotoShape): PhotoShape {
  return { ...shape, x1: 1 - shape.y1, y1: shape.x1, x2: 1 - shape.y2, y2: shape.x2 };
}
export async function rotatePhoto(photo: PiecePhoto): Promise<PiecePhoto> {
  const img = new Image(); img.src = photo.data; await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight; canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Não foi possível girar a foto.');
  ctx.translate(canvas.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(img, 0, 0);
  return { ...photo, data: canvas.toDataURL('image/jpeg', 0.95), width: canvas.width, height: canvas.height,
    ...(photo.shapes ? { shapes: photo.shapes.map(rotatePhotoShape) } : {}) };
}
