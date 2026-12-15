import { clampView, cropSide, initialView, maxZoom, panView, rotateView, toCrop } from './crop-math';

describe('crop editor maths (09-revision §2.3)', () => {
  it('starts centred with the whole short side in the circle', () => {
    const v = initialView(1600, 1200);
    expect(toCrop(v)).toEqual({ x: 200, y: 0, size: 1200, rotate: 0 });
  });

  it('never lets the circle leave the picture', () => {
    let v = initialView(1600, 1200);
    v = panView(v, 5000, 5000, 1);   // drag far right and down: the picture moves, the circle stays inside
    expect(toCrop(v)).toEqual({ x: 0, y: 0, size: 1200, rotate: 0 });
    v = panView(v, -9000, -9000, 1);
    expect(toCrop(v)).toEqual({ x: 400, y: 0, size: 1200, rotate: 0 });
  });

  it('stops zooming where fewer than 320 real pixels would fill the circle, and at 4×', () => {
    expect(maxZoom({ width: 640, height: 480 })).toBe(1.5);
    expect(maxZoom({ width: 4000, height: 3000 })).toBe(4);
    expect(maxZoom({ width: 320, height: 320 })).toBe(1);
    const v = clampView({ ...initialView(640, 480), zoom: 10 });
    expect(v.zoom).toBe(1.5);
    expect(cropSide(v)).toBe(320);
    expect(toCrop(v).size).toBe(320);
  });

  it('zooming in and moving picks the right square', () => {
    const v = clampView({ ...initialView(1000, 1000), zoom: 2, cx: 750, cy: 750 });
    expect(toCrop(v)).toEqual({ x: 500, y: 500, size: 500, rotate: 0 });
  });

  it('rotating swaps the sides and keeps the crop inside the turned picture', () => {
    const v = rotateView(initialView(1600, 1200));
    expect(v.rotate).toBe(90);
    const c = toCrop(v);
    expect(c.rotate).toBe(90);
    expect(c.x + c.size).toBeLessThanOrEqual(1200);
    expect(c.y + c.size).toBeLessThanOrEqual(1600);
    expect(rotateView(rotateView(rotateView(v))).rotate).toBe(0);
  });
});
