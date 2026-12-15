import { describe, expect, it } from 'vitest';
import { CalendarEntry } from '../data/task.models';
import { byDay, calendarParams, calendarStateFromParams, hourSpan, isoAdd, monthGrid, rangeOf, step, weekDays, weekStart } from './calendar-grid';

const entry = (date: string, start: string | null = null, end: string | null = null): CalendarEntry => ({
  kind: 'event', id: date + start, reference: null, title: 't', date, start, end, priority: null, status: null, overdue: false,
  confidentiality: 'internal', link: null, type: 'meeting', verification: null, recurring: false, cancelled: false, workItemReference: null, scheduled: false,
});

describe('calendar grid', () => {
  it('adds days across months and years', () => {
    expect(isoAdd('2026-12-31', 1)).toBe('2027-01-01');
    expect(isoAdd('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('starts weeks on Sunday', () => {
    expect(weekStart('2026-12-15')).toBe('2026-12-13');
    expect(weekStart('2026-12-13')).toBe('2026-12-13');
    expect(weekDays('2026-12-15')).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
  });
  it('builds a 6-week month from the Sunday before the 1st', () => {
    const g = monthGrid('2026-12-15');
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-11-29');
    expect(g[2]).toBe('2026-12-01');
    expect(g[41]).toBe('2027-01-09');
  });
  it('asks the API for at most 42 days', () => {
    expect(rangeOf('month', '2026-12-15')).toEqual({ from: '2026-11-29', to: '2027-01-09' });
    expect(rangeOf('week', '2026-12-15')).toEqual({ from: '2026-12-13', to: '2026-12-19' });
  });
  it('pages by month or week', () => {
    expect(step('month', '2026-12-15', 1)).toBe('2027-01-01');
    expect(step('month', '2026-01-31', -1)).toBe('2025-12-01');
    expect(step('week', '2026-12-15', -1)).toBe('2026-12-08');
  });
  it('reads and writes the URL', () => {
    const s = calendarStateFromParams({ view: 'week', date: '2026-12-20', kinds: 'task,event', event: 'e1' }, '2026-12-15');
    expect(s).toEqual({ view: 'week', date: '2026-12-20', scope: 'mine', kinds: ['task', 'event'], event: 'e1' });
    expect(calendarStateFromParams({ date: 'bad' }, '2026-12-15', true)).toMatchObject({ view: 'agenda', date: '2026-12-15' });
    expect(calendarParams({ view: 'month', date: '2026-12-15', scope: 'mine', kinds: ['task', 'work_item', 'event'], event: null }, '2026-12-15'))
      .toEqual({ view: null, date: null, scope: null, kinds: null, event: null });
  });
  it('groups entries by day, all-day first', () => {
    const m = byDay([entry('2026-12-15', '10:00'), entry('2026-12-15'), entry('2026-12-16', '09:00')]);
    expect(m.get('2026-12-15')?.map((e) => e.start)).toEqual([null, '10:00']);
    expect(m.get('2026-12-16')).toHaveLength(1);
  });
  it('stretches the time grid to fit events', () => {
    expect(hourSpan([])).toEqual({ first: 8, last: 17 });
    expect(hourSpan([entry('2026-12-15', '07:30', '08:30'), entry('2026-12-15', '18:00')])).toEqual({ first: 7, last: 19 });
  });
});
