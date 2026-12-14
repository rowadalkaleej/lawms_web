/** Smallest panel width while dragging (the area's own width wins when it is narrower). */
export const PANEL_MIN_WIDTH = 360;
/** Width a panel opens at. */
export const PANEL_DEFAULT_WIDTH = 560;
/** Releasing the edge this close to the far side of the content area opens the full page. */
export const PANEL_SNAP_DISTANCE = 64;
/** Arrow-key step on the resize handle. */
export const PANEL_KEY_STEP = 40;

export interface Area { left: number; right: number; }

/**
 * The panel sits at the inline end of the content area (the side away from the sidebar): the left in RTL,
 * the right in LTR. Its free edge faces the sidebar, so dragging toward the sidebar makes it wider.
 */
export function widthAt(pointerX: number, area: Area, rtl: boolean): { width: number; full: boolean } {
  const total = area.right - area.left;
  const raw = rtl ? pointerX - area.left : area.right - pointerX;
  return { width: clampWidth(raw, total), full: raw >= total - PANEL_SNAP_DISTANCE };
}

export function clampWidth(width: number, total: number): number {
  return Math.round(Math.max(Math.min(PANEL_MIN_WIDTH, total), Math.min(width, total)));
}

/** Arrow keys move the free edge the way the arrow points. */
export function widthAfterKey(key: string, width: number, total: number, rtl: boolean): { width: number; full: boolean } | null {
  const grow = rtl ? 'ArrowRight' : 'ArrowLeft';
  const shrink = rtl ? 'ArrowLeft' : 'ArrowRight';
  if (key !== grow && key !== shrink) return null;
  const next = width + (key === grow ? PANEL_KEY_STEP : -PANEL_KEY_STEP);
  return { width: clampWidth(next, total), full: next >= total - PANEL_SNAP_DISTANCE };
}

/* ---- Phones: the panel is a bottom sheet. Drag its grabber up to the top for the full page, down to close. ---- */

/** Share of the screen a sheet opens at. */
export const SHEET_DEFAULT_SHARE = 0.86;
/** Releasing the sheet lower than this closes it. */
export const SHEET_CLOSE_HEIGHT = 180;
/** Smallest height while dragging. */
export const SHEET_MIN_HEIGHT = 120;

export interface Span { top: number; bottom: number; }

/** Height of the sheet when its top edge follows the pointer. */
export function sheetAt(pointerY: number, area: Span): { height: number; full: boolean; close: boolean } {
  const total = area.bottom - area.top;
  const raw = area.bottom - pointerY;
  return {
    height: Math.round(Math.max(Math.min(SHEET_MIN_HEIGHT, total), Math.min(raw, total))),
    full: raw >= total - PANEL_SNAP_DISTANCE,
    close: raw < SHEET_CLOSE_HEIGHT,
  };
}

/** Arrow keys on the grabber: up grows the sheet (to the full page past the top), down shrinks it. */
export function sheetAfterKey(key: string, height: number, total: number): { height: number; full: boolean } | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const next = height + (key === 'ArrowUp' ? PANEL_KEY_STEP : -PANEL_KEY_STEP);
  return { height: Math.round(Math.max(Math.min(SHEET_CLOSE_HEIGHT, total), Math.min(next, total))), full: next >= total - PANEL_SNAP_DISTANCE };
}
