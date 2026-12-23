import { Params } from '@angular/router';
import {
  LETTER_SORTS, LETTER_STATUSES, LETTER_TABS, LETTER_TYPES, LetterQuery, LetterSort, LetterStatus, LetterTab, LetterType,
} from '../data/correspondence.models';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

/** Reads the list state from the URL; unknown values are dropped. */
export function letterQueryFromParams(p: Params): LetterQuery {
  const one = <T extends string>(v: unknown, all: readonly T[]): T | undefined => (all.includes(v as T) ? (v as T) : undefined);
  const match = (v: unknown, re: RegExp): string | undefined => (typeof v === 'string' && re.test(v) ? v : undefined);
  const status = typeof p['status'] === 'string' ? p['status'].split(',').filter((s): s is LetterStatus => LETTER_STATUSES.includes(s as LetterStatus)) : [];
  return {
    tab: one<LetterTab>(p['tab'], LETTER_TABS) ?? 'mine', type: one<LetterType>(p['type'], LETTER_TYPES), status: status.length ? status : undefined,
    responsibleId: match(p['responsible'], ID), workItemId: match(p['workItem'], ID), from: match(p['from'], DATE), to: match(p['to'], DATE),
    overdue: p['overdue'] === 'true' || undefined, archived: p['archived'] === 'true' || undefined,
    q: typeof p['q'] === 'string' && p['q'].trim() ? p['q'].trim() : undefined, sort: one<LetterSort>(p['sort'], LETTER_SORTS),
    page: Math.max(1, Number(p['page']) || 1), pageSize: [10, 25, 50, 100].includes(Number(p['size'])) ? Number(p['size']) : 25,
  };
}

export function letterParamsFromQuery(q: LetterQuery): Params {
  return {
    tab: q.tab === 'mine' ? null : q.tab, type: q.type ?? null, status: q.status?.length ? q.status.join(',') : null, responsible: q.responsibleId ?? null,
    workItem: q.workItemId ?? null, from: q.from ?? null, to: q.to ?? null, overdue: q.overdue ? 'true' : null, archived: q.archived ? 'true' : null,
    q: q.q ?? null, sort: q.sort ?? null, page: q.page > 1 ? q.page : null, size: q.pageSize !== 25 ? q.pageSize : null,
  };
}

/** Filters behind the "Filters" button (the type has its own buttons). */
export function letterFilterCount(q: LetterQuery): number {
  return [q.status?.length, q.responsibleId, q.workItemId, q.from || q.to, q.overdue, q.archived].filter(Boolean).length;
}
