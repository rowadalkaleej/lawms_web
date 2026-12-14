import { Params } from '@angular/router';
import { AuditFilter, MAX_RANGE_DAYS } from './audit.models';

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDay(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
}

/** Default filter: the last 7 days, today included (06-frontend §3.5). */
export function defaultFilter(now = new Date()): AuditFilter {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  return { from: ymd(from), to: ymd(now) };
}

/** Local days → [start of `from`, start of the day after `to`) in UTC ISO, the API's half-open range. */
export function rangeToUtc(from: string, to: string): { from: string; to: string } {
  const f = parseDay(from) ?? new Date();
  const t = parseDay(to) ?? new Date();
  const end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  return { from: f.toISOString(), to: end.toISOString() };
}

/** Days covered by the range, both ends included; null when a date is missing or invalid. */
export function rangeDays(from: string, to: string): number | null {
  const f = parseDay(from);
  const t = parseDay(to);
  if (!f || !t) return null;
  return Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(f.getFullYear(), f.getMonth(), f.getDate())) / 86_400_000) + 1;
}

/** 'order' when to < from, 'tooLong' above 92 days (API rule Audit.RangeTooLarge), else null. */
export function rangeError(from: string, to: string): 'missing' | 'order' | 'tooLong' | null {
  const days = rangeDays(from, to);
  if (days === null) return 'missing';
  if (days < 1) return 'order';
  if (days > MAX_RANGE_DAYS) return 'tooLong';
  return null;
}

const KEYS: (keyof AuditFilter)[] = ['from', 'to', 'userId', 'employeeId', 'module', 'action', 'outcome', 'entityName', 'entityId', 'search'];

/** Filter ↔ URL query, so a filtered view can be reloaded and shared. */
export function filterToQuery(f: AuditFilter): Params {
  const q: Params = {};
  for (const k of KEYS) q[k] = f[k] || null;
  return q;
}

export function filterFromQuery(q: Params, now = new Date()): AuditFilter {
  const d = defaultFilter(now);
  const f: AuditFilter = { from: typeof q['from'] === 'string' && parseDay(q['from']) ? q['from'] : d.from, to: typeof q['to'] === 'string' && parseDay(q['to']) ? q['to'] : d.to };
  for (const k of KEYS.slice(2)) {
    const v = q[k];
    if (typeof v === 'string' && v) (f as unknown as Record<string, string>)[k] = v;
  }
  if (f.outcome && f.outcome !== 'Success' && f.outcome !== 'Failure') delete f.outcome;
  return f;
}
