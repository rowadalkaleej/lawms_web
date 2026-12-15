/**
 * Picture rules checked in the browser before anything is uploaded (feature 02 revision 1, 09-revision §2.5).
 * The API checks every rule again and decides; these only give a clear message early.
 */
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_MIN_SIDE = 320;
export const PHOTO_MAX_SIDE = 8000;
export const PHOTO_MAX_PIXELS = 40_000_000;
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

export type PhotoFormat = 'jpeg' | 'png' | 'webp';

/** V1: the real format from the first bytes; file names and declared types are ignored. */
export function sniffFormat(b: Uint8Array): PhotoFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  return null;
}

/** V5: animated PNG has an acTL chunk before the image data; animated WebP sets the VP8X animation flag. */
export function isAnimated(b: Uint8Array, format: PhotoFormat): boolean {
  if (format === 'webp') return b.length >= 21 && ascii(b, 12, 4) === 'VP8X' && (b[20] & 0x02) !== 0;
  if (format !== 'png') return false;
  let i = 8;
  while (i + 8 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    i += 12 + len;
  }
  return false;
}

/** V2 and the empty file: the i18n key of the problem, or null. */
export function sizeProblem(bytes: number): string | null {
  if (bytes === 0) return 'errors.Photo.Empty';
  if (bytes > PHOTO_MAX_BYTES) return 'errors.Photo.TooLarge';
  return null;
}

/** V3 and V4 on the decoded picture: the i18n key of the problem, or null. */
export function dimensionProblem(width: number, height: number): string | null {
  if (width > PHOTO_MAX_SIDE || height > PHOTO_MAX_SIDE || width * height > PHOTO_MAX_PIXELS) return 'errors.Photo.DimensionsOutOfRange';
  if (Math.min(width, height) < PHOTO_MIN_SIDE) return 'errors.Photo.TooSmall';
  return null;
}

export type CheckedPhoto = { ok: true; file: Blob; image: ImageBitmap } | { ok: false; problem: string };

/**
 * Runs V1–V5 on a picked or captured file. The decoded picture (EXIF orientation applied, like the API)
 * is returned for the crop editor. Header-size checks run before decoding, so huge pictures are not decoded.
 */
export async function checkPhoto(file: Blob): Promise<CheckedPhoto> {
  const size = sizeProblem(file.size);
  if (size) return { ok: false, problem: size };
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  const format = sniffFormat(head);
  if (!format) return { ok: false, problem: 'errors.Photo.UnsupportedType' };
  if (isAnimated(head, format)) return { ok: false, problem: 'errors.Photo.Animated' };
  const declared = headerSize(head, format);
  if (declared) {
    const early = dimensionProblem(declared.width, declared.height);
    if (early === 'errors.Photo.DimensionsOutOfRange') return { ok: false, problem: early };
  }
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return { ok: false, problem: 'errors.Photo.Corrupt' };
  }
  const dims = dimensionProblem(image.width, image.height);
  if (dims) {
    image.close();
    return { ok: false, problem: dims };
  }
  return { ok: true, file, image };
}

/** Width and height from the PNG IHDR, the WebP header or the first JPEG SOF marker, when present in the head. */
export function headerSize(b: Uint8Array, format: PhotoFormat): { width: number; height: number } | null {
  if (format === 'png' && b.length >= 24) return { width: u32be(b, 16), height: u32be(b, 20) };
  if (format === 'webp' && b.length >= 30) {
    const chunk = ascii(b, 12, 4);
    if (chunk === 'VP8X') return { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    if (chunk === 'VP8 ') return { width: ((b[27] << 8) | b[26]) & 0x3fff, height: ((b[29] << 8) | b[28]) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  if (format === 'jpeg') {
    let i = 2;
    while (i + 9 < b.length && b[i] === 0xff) {
      const marker = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
      }
      i += 2 + len;
    }
  }
  return null;
}

function ascii(b: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...b.subarray(start, start + length));
}
function u32be(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}
function u24le(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
}
