import { Params } from '@angular/router';
import {
  DOCUMENT_LINKED_TO, DOCUMENT_SORTS, DOCUMENT_TABS, DocumentLinkedTo, DocumentQuery, DocumentSort, DocumentTab,
} from '../data/document.models';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

/** Reads the list state from the URL; unknown values are dropped. */
export function documentQueryFromParams(p: Params): DocumentQuery {
  const one = <T extends string>(v: unknown, all: readonly T[]): T | undefined => (all.includes(v as T) ? (v as T) : undefined);
  const match = (v: unknown, re: RegExp): string | undefined => (typeof v === 'string' && re.test(v) ? v : undefined);
  const on = (v: unknown): true | undefined => v === 'true' || undefined;
  return {
    tab: one<DocumentTab>(p['tab'], DOCUMENT_TABS) ?? 'all', categoryId: match(p['category'], ID), linkedTo: one<DocumentLinkedTo>(p['linkedTo'], DOCUMENT_LINKED_TO),
    workItemId: match(p['workItem'], ID), onHold: on(p['onHold']), approved: on(p['approved']), from: match(p['from'], DATE), to: match(p['to'], DATE),
    archived: on(p['archived']), q: typeof p['q'] === 'string' && p['q'].trim() ? p['q'].trim().slice(0, 100) : undefined,
    sort: one<DocumentSort>(p['sort'], DOCUMENT_SORTS), page: Math.max(1, Math.trunc(Number(p['page'])) || 1),
    pageSize: [10, 25, 50, 100].includes(Number(p['size'])) ? Number(p['size']) : 25,
  };
}

/** Only non-default values go in the URL. */
export function documentParamsFromQuery(q: DocumentQuery): Params {
  const on = (v?: boolean) => (v ? 'true' : null);
  return {
    tab: q.tab === 'all' ? null : q.tab, category: q.categoryId ?? null, linkedTo: q.linkedTo ?? null, workItem: q.workItemId ?? null, onHold: on(q.onHold),
    approved: on(q.approved), from: q.from ?? null, to: q.to ?? null, archived: on(q.archived), q: q.q ?? null, sort: q.sort ?? null,
    page: q.page > 1 ? q.page : null, size: q.pageSize !== 25 ? q.pageSize : null,
  };
}

/** Filters behind the "Filters" button (the category has its own field in front). */
export function documentFilterCount(q: DocumentQuery): number {
  return [q.linkedTo, q.workItemId, q.onHold, q.approved, q.from || q.to, q.archived].filter(Boolean).length;
}
