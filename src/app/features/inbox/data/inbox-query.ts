import { Params } from '@angular/router';
import { InboxCounts, InboxQuery, PAGE_TABS, PURPOSES, PageTab, RoutingPurpose, SubjectKind } from './inbox.models';

const SORTS = ['due', 'newest', 'oldest', 'priority'] as const;
const KINDS: readonly SubjectKind[] = ['work_item', 'task'];

/** Reads the inbox state from the URL (?tab=…&q=…); unknown values are dropped. tab is null when not given. */
export function inboxQueryFromParams(p: Params): InboxQuery & { tabGiven: boolean } {
  const tab = PAGE_TABS.includes(p['tab']) ? (p['tab'] as PageTab) : null;
  const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).map(String);
  const purpose = list(p['purpose']).filter((x): x is RoutingPurpose => (PURPOSES as readonly string[]).includes(x));
  const page = Math.max(1, Number.parseInt(p['page'], 10) || 1);
  const size = Number.parseInt(p['pageSize'], 10);
  return {
    tab: tab ?? 'pending', tabGiven: !!tab,
    purpose: purpose.length ? purpose : undefined,
    kind: KINDS.includes(p['kind']) ? p['kind'] : undefined,
    overdue: p['overdue'] === 'true' || undefined,
    q: typeof p['q'] === 'string' && p['q'].trim() ? p['q'].trim().slice(0, 100) : undefined,
    sort: (SORTS as readonly string[]).includes(p['sort']) ? p['sort'] : undefined,
    page, pageSize: [10, 25, 50].includes(size) ? size : 25,
  };
}

export function inboxParamsFromQuery(q: InboxQuery): Params {
  return {
    tab: q.tab, q: q.q || null, purpose: q.purpose?.length ? q.purpose.join(',') : null, kind: q.kind ?? null, overdue: q.overdue ? 'true' : null,
    sort: q.sort ?? null, page: q.page > 1 ? q.page : null, pageSize: q.pageSize !== 25 ? q.pageSize : null,
  };
}

export function inboxFilterCount(q: InboxQuery): number {
  return (q.purpose?.length ? 1 : 0) + (q.kind ? 1 : 0) + (q.overdue ? 1 : 0);
}

/** The count shown on a tab, or null for tabs without one (sent, completed). */
export function tabCount(c: InboxCounts | null, tab: PageTab): number | null {
  if (!c) return null;
  switch (tab) {
    case 'pending': return c.pending;
    case 'information': return c.information;
    case 'reviews': return c.reviewsApprovals;
    case 'awaiting': return c.awaiting;
    case 'returned': return c.returned;
    default: return null;
  }
}

/** Default tab when the URL names none: the first non-empty of Pending, For information, Reviews (prototype). */
export function defaultTab(c: InboxCounts | null): PageTab {
  if (!c) return 'pending';
  if (c.pending) return 'pending';
  if (c.information) return 'information';
  if (c.reviewsApprovals) return 'reviews';
  return 'pending';
}
