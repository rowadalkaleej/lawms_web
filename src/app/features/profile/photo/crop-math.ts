import { PHOTO_MIN_SIDE } from './image-rules';

/** The square sent to the API, in pixels of the picture after its EXIF orientation and the rotation. */
export interface PhotoCrop { x: number; y: number; size: number; rotate: 0 | 90 | 180 | 270 }

/** Crop editor state (09-revision §2.3): zoom 1 = the whole short side fits the circle. */
export interface CropView {
  /** Picture size after EXIF orientation, before rotation. */
  width: number;
  height: number;
  rotate: 0 | 90 | 180 | 270;
  zoom: number;
  /** Centre of the circle, in rotated-picture pixels. */
  cx: number;
  cy: number;
}

export const MAX_ZOOM = 4;

export function rotatedSize(v: Pick<CropView, 'width' | 'height' | 'rotate'>): { w: number; h: number } {
  return v.rotate === 90 || v.rotate === 270 ? { w: v.height, h: v.width } : { w: v.width, h: v.height };
}

/** Highest zoom that still keeps at least 320 real pixels inside the circle (never blurry), capped at 4×. */
export function maxZoom(v: Pick<CropView, 'width' | 'height'>): number {
  return Math.max(1, Math.min(MAX_ZOOM, Math.min(v.width, v.height) / PHOTO_MIN_SIDE));
}

/** Side of the circle's square in picture pixels at the current zoom. */
export function cropSide(v: CropView): number {
  return Math.min(v.width, v.height) / v.zoom;
}

/** Keeps zoom in range and the circle inside the picture: there are never empty edges. */
export function clampView(v: CropView): CropView {
  const zoom = Math.min(Math.max(v.zoom, 1), maxZoom(v));
  const next = { ...v, zoom };
  const { w, h } = rotatedSize(next);
  const half = cropSide(next) / 2;
  return { ...next, cx: Math.min(Math.max(v.cx, half), w - half), cy: Math.min(Math.max(v.cy, half), h - half) };
}

/** A centred view at zoom 1. */
export function initialView(width: number, height: number, rotate: CropView['rotate'] = 0): CropView {
  const { w, h } = rotatedSize({ width, height, rotate });
  return clampView({ width, height, rotate, zoom: 1, cx: w / 2, cy: h / 2 });
}

/** Turns the picture 90° clockwise, keeping the zoom and centring it again. */
export function rotateView(v: CropView): CropView {
  return clampView({ ...initialView(v.width, v.height, ((v.rotate + 90) % 360) as CropView['rotate']), zoom: v.zoom });
}

/** Moves the picture by a drag of (dx, dy) screen pixels when `scale` screen pixels show one picture pixel. */
export function panView(v: CropView, dx: number, dy: number, scale: number): CropView {
  return clampView({ ...v, cx: v.cx - dx / scale, cy: v.cy - dy / scale });
}

/** Whole-pixel crop box for the API, always inside the rotated picture and at least 320 px. */
export function toCrop(v: CropView): PhotoCrop {
  const { w, h } = rotatedSize(v);
  const size = Math.max(Math.min(Math.floor(cropSide(v)), w, h), Math.min(PHOTO_MIN_SIDE, w, h));
  const x = Math.min(Math.max(Math.round(v.cx - size / 2), 0), w - size);
  const y = Math.min(Math.max(Math.round(v.cy - size / 2), 0), h - size);
  return { x, y, size, rotate: v.rotate };
}

/**
 * Draws the picture as the view shows it: the circle's square fills `side` pixels, centred at (ox, oy).
 * Used for the editor stage and the live previews.
 */
export function drawView(ctx: CanvasRenderingContext2D, image: CanvasImageSource, v: CropView, side: number, ox: number, oy: number): void {
  const scale = side / cropSide(v);
  const { w, h } = rotatedSize(v);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.translate(-v.cx, -v.cy);
  // Now in rotated-picture pixels; draw the picture turned clockwise like the API does.
  if (v.rotate === 90) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
  else if (v.rotate === 180) { ctx.translate(w, h); ctx.rotate(Math.PI); }
  else if (v.rotate === 270) { ctx.translate(0, h); ctx.rotate((3 * Math.PI) / 2); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, v.width, v.height);
  ctx.restore();
}
