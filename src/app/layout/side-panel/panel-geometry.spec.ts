import { describe, expect, it } from 'vitest';
import { PANEL_MIN_WIDTH, SHEET_MIN_HEIGHT, sheetAfterKey, sheetAt, widthAfterKey, widthAt } from './panel-geometry';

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

describe('sheetAt (phone bottom sheet)', () => {
  const screen = { top: 0, bottom: 800 };

  it('follows the pointer from the bottom edge', () => {
    expect(sheetAt(300, screen)).toEqual({ height: 500, full: false, close: false });
  });

  it('turns into the full page when dragged to the top', () => {
    expect(sheetAt(40, screen).full).toBe(true);
    expect(sheetAt(100, screen).full).toBe(false);
  });

  it('closes when dragged down low', () => {
    expect(sheetAt(700, screen).close).toBe(true);
    expect(sheetAt(700, screen).height).toBe(SHEET_MIN_HEIGHT);
  });
});

describe('sheetAfterKey', () => {
  it('grows with ArrowUp and shrinks with ArrowDown', () => {
    expect(sheetAfterKey('ArrowUp', 500, 800)).toEqual({ height: 540, full: false });
    expect(sheetAfterKey('ArrowDown', 500, 800)).toEqual({ height: 460, full: false });
  });

  it('opens the full page past the top and ignores other keys', () => {
    expect(sheetAfterKey('ArrowUp', 760, 800)?.full).toBe(true);
    expect(sheetAfterKey('ArrowLeft', 500, 800)).toBeNull();
  });
});
