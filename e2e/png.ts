import { deflateSync } from 'node:zlib';

/** A solid navy PNG built in memory, so the tests need no binary fixture files. */
export function PNG(width: number, height: number): Buffer {
  return pngFrom(width, height, () => [38, 64, 137]);
}

/** A colourful diagonal gradient with a light circle, for screenshots of the crop editor. */
export function GRADIENT_PNG(width: number, height: number): Buffer {
  const cx = width / 2, cy = height * 0.42, r = Math.min(width, height) * 0.22;
  return pngFrom(width, height, (x, y) => {
    if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return [238, 244, 252];
    const t = (x / width + y / height) / 2;
    return [Math.round(38 + 208 * t * t), Math.round(64 + 76 * t), Math.round(137 - 106 * t)];
  });
}

function pngFrom(width: number, height: number, colour: (x: number, y: number) => number[]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, (_, y) =>
    Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, (_, x) => colour(x, y)).flat())])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
