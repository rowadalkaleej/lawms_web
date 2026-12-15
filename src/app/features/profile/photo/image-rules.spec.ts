import { dimensionProblem, headerSize, isAnimated, sizeProblem, sniffFormat } from './image-rules';

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: number[]) => [...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
const png = (w: number, h: number, ...extra: number[][]) =>
  new Uint8Array([...PNG_SIG, ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]), ...extra.flat(), ...chunk('IDAT', [0])]);

describe('picture rules in the browser (09-revision §2.5)', () => {
  it('V1: knows JPEG, PNG and WebP by their bytes, nothing else', () => {
    expect(sniffFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffFormat(png(400, 400))).toBe('png');
    expect(sniffFormat(new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')]))).toBe('webp');
    expect(sniffFormat(new Uint8Array(ascii('GIF89a')))).toBeNull();
    expect(sniffFormat(new Uint8Array(ascii('<svg xmlns="http://www.w3.org/2000/svg"/>')))).toBeNull();
    expect(sniffFormat(new Uint8Array([0x4d, 0x5a, 0x90, 0]))).toBeNull(); // a renamed .exe
  });

  it('V2: empty and over 10 MB are refused', () => {
    expect(sizeProblem(0)).toBe('errors.Photo.Empty');
    expect(sizeProblem(10 * 1024 * 1024)).toBeNull();
    expect(sizeProblem(10 * 1024 * 1024 + 1)).toBe('errors.Photo.TooLarge');
  });

  it('V3 / V4: at least 320 on the short side, at most 8000 per side and 40 megapixels', () => {
    expect(dimensionProblem(320, 320)).toBeNull();
    expect(dimensionProblem(4000, 3000)).toBeNull();
    expect(dimensionProblem(319, 1000)).toBe('errors.Photo.TooSmall');
    expect(dimensionProblem(8001, 400)).toBe('errors.Photo.DimensionsOutOfRange');
    expect(dimensionProblem(7000, 7000)).toBe('errors.Photo.DimensionsOutOfRange');
  });

  it('V5: animated PNG and WebP are recognised', () => {
    expect(isAnimated(png(400, 400), 'png')).toBe(false);
    expect(isAnimated(png(400, 400, chunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0])), 'png')).toBe(true);
    const vp8x = (flags: number) => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii('VP8X'), 10, 0, 0, 0, flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(isAnimated(vp8x(0x02), 'webp')).toBe(true);
    expect(isAnimated(vp8x(0x10), 'webp')).toBe(false);
  });

  it('reads the size from the header, so huge pictures are refused before decoding', () => {
    expect(headerSize(png(9000, 500), 'png')).toEqual({ width: 9000, height: 500 });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x0b, 0xb8, 0x0f, 0xa0, 3]);
    expect(headerSize(jpeg, 'jpeg')).toEqual({ width: 4000, height: 3000 });
  });
});
