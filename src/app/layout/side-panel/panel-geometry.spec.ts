import { describe, expect, it } from 'vitest';
import { PANEL_MIN_WIDTH, widthAfterKey, widthAt } from './panel-geometry';

const area = { left: 300, right: 1300 }; // 1000px wide

describe('widthAt', () => {
  it('measures from the left edge in RTL (panel on the left, sidebar on the right)', () => {
    expect(widthAt(900, area, true)).toEqual({ width: 600, full: false });
  });

  it('measures from the right edge in LTR (panel on the right, sidebar on the left)', () => {
    expect(widthAt(700, area, false)).toEqual({ width: 600, full: false });
  });

  it('snaps to full page near the far edge', () => {
    expect(widthAt(1290, area, true).full).toBe(true);
    expect(widthAt(310, area, false).full).toBe(true);
    expect(widthAt(1200, area, true).full).toBe(false);
  });

  it('never goes below the minimum or past the area', () => {
    expect(widthAt(320, area, true).width).toBe(PANEL_MIN_WIDTH);
    expect(widthAt(2000, area, true).width).toBe(1000);
  });

  it('uses the whole area when it is narrower than the minimum', () => {
    expect(widthAt(100, { left: 0, right: 300 }, false).width).toBe(300);
  });
});

describe('widthAfterKey', () => {
  it('grows toward the sidebar side', () => {
    expect(widthAfterKey('ArrowRight', 560, 1000, true)?.width).toBe(600);
    expect(widthAfterKey('ArrowLeft', 560, 1000, false)?.width).toBe(600);
    expect(widthAfterKey('ArrowLeft', 560, 1000, true)?.width).toBe(520);
  });

  it('asks for the full page when it reaches the far edge', () => {
    expect(widthAfterKey('ArrowRight', 920, 1000, true)?.full).toBe(true);
  });

  it('ignores other keys', () => {
    expect(widthAfterKey('Enter', 560, 1000, true)).toBeNull();
  });
});
