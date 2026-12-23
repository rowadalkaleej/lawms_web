import { Params } from '@angular/router';
import { CalendarEntry } from '../data/task.models';

export type CalendarView = 'month' | 'week' | 'agenda';
export type CalendarScope = 'mine' | 'everyone';
export const CALENDAR_VIEWS: readonly CalendarView[] = ['month', 'week', 'agenda'];
export const ENTRY_KINDS = ['task', 'work_item', 'report', 'correspondence', 'event'] as const;

export interface CalendarState { view: CalendarView; date: string; scope: CalendarScope; kinds: string[]; event: string | null; }

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Dates are plain yyyy-MM-dd strings; arithmetic runs in UTC so no time zone shifts a day. */
export function isoAdd(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function weekday(iso: string): number { return new Date(`${iso}T00:00:00Z`).getUTCDay(); }
export function monthStart(iso: string): string { return `${iso.slice(0, 7)}-01`; }
export function addMonths(iso: string, n: number): string {
  const d = new Date(`${monthStart(iso)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** The Sunday that starts the week of a day (the department's week starts on Sunday). */
export function weekStart(iso: string): string { return isoAdd(iso, -weekday(iso)); }

/** Month view: always 6 weeks (42 days) from the Sunday on or before the 1st. */
export function monthGrid(iso: string): string[] {
  const first = weekStart(monthStart(iso));
  return Array.from({ length: 42 }, (_, i) => isoAdd(first, i));
}
export function weekDays(iso: string): string[] {
  const first = weekStart(iso);
  return Array.from({ length: 7 }, (_, i) => isoAdd(first, i));
}

/** The range the API is asked for (≤ 42 days, 05-api §4). */
export function rangeOf(view: CalendarView, iso: string): { from: string; to: string } {
  const days = view === 'month' ? monthGrid(iso) : weekDays(iso);
  return { from: days[0], to: days[days.length - 1] };
}

/** Previous / next page of the current view. */
export function step(view: CalendarView, iso: string, dir: 1 | -1): string {
  return view === 'month' ? addMonths(iso, dir) : isoAdd(iso, 7 * dir);
}

export function calendarStateFromParams(p: Params, today: string, phone = false): CalendarState {
  const view = (CALENDAR_VIEWS as readonly string[]).includes(p['view']) ? (p['view'] as CalendarView) : phone ? 'agenda' : 'month';
  const date = typeof p['date'] === 'string' && ISO.test(p['date']) ? p['date'] : today;
  const scope: CalendarScope = p['scope'] === 'everyone' ? 'everyone' : 'mine';
  const kinds = typeof p['kinds'] === 'string' && p['kinds']
    ? (p['kinds'] as string).split(',').filter((k) => (ENTRY_KINDS as readonly string[]).includes(k))
    : [...ENTRY_KINDS];
  return { view, date, scope, kinds, event: typeof p['event'] === 'string' ? p['event'] : null };
}

export function calendarParams(s: CalendarState, today: string): Params {
  return {
    view: s.view === 'month' ? null : s.view, date: s.date === today ? null : s.date, scope: s.scope === 'mine' ? null : s.scope,
    kinds: s.kinds.length === ENTRY_KINDS.length ? null : s.kinds.join(','), event: null,
  };
}

/** Entries by day; timed entries after all-day ones, by start time. */
export function byDay(entries: readonly CalendarEntry[]): Map<string, CalendarEntry[]> {
  const map = new Map<string, CalendarEntry[]>();
  for (const e of entries) {
    const list = map.get(e.date) ?? [];
    list.push(e);
    map.set(e.date, list);
  }
  for (const list of map.values()) list.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  return map;
}

/** "09:30" → minutes after midnight. */
export function minutes(time: string | null): number | null {
  if (!time) return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** Hours shown in the week time grid: 08:00–17:00 at least, stretched to fit the earliest / latest event. */
export function hourSpan(entries: readonly CalendarEntry[]): { first: number; last: number } {
  let first = 8;
  let last = 17;
  for (const e of entries) {
    const s = minutes(e.start);
    const en = minutes(e.end) ?? (s !== null ? s + 60 : null);
    if (s !== null) first = Math.min(first, Math.floor(s / 60));
    if (en !== null) last = Math.max(last, Math.ceil(en / 60));
  }
  return { first, last: Math.min(24, last) };
}
