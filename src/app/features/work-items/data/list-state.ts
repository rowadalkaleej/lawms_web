import { Params } from '@angular/router';
import { TABS, WorkItemQuery, WorkItemSort, WorkItemTab } from './work-item.models';

const SORTS: readonly WorkItemSort[] = ['due', '-due', 'priority', '-updated', 'reference'];
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).filter(Boolean);

/** The list query kept in the URL (06-frontend §2), so links, reload and back show the same list. */
export function queryFromParams(p: Params): WorkItemQuery {
  const tab = TABS.includes(p['tab']) ? (p['tab'] as WorkItemTab) : 'active';
  const sort = SORTS.includes(p['sort']) ? (p['sort'] as WorkItemSort) : undefined;
  const page = Math.max(1, Number.parseInt(p['page'] ?? '1', 10) || 1);
  const size = Number.parseInt(p['size'] ?? '25', 10);
  return {
    tab,
    q: typeof p['q'] === 'string' && p['q'].trim() ? p['q'].trim().slice(0, 100) : undefined,
    categoryId: list(p['category']),
    status: list(p['status']),
    priority: list(p['priority']),
    confidentiality: list(p['level']),
    ownerId: typeof p['owner'] === 'string' && p['owner'] ? p['owner'] : undefined,
    dueFrom: isDate(p['from']) ? p['from'] : undefined,
    dueTo: isDate(p['to']) ? p['to'] : undefined,
    closedFrom: isDate(p['closedFrom']) ? p['closedFrom'] : undefined,
    closedTo: isDate(p['closedTo']) ? p['closedTo'] : undefined,
    overdue: p['overdue'] === '1' || p['overdue'] === 'true' || undefined,
    sort,
    page,
    pageSize: [10, 25, 50, 100].includes(size) ? size : 25,
  };
}

/** Only non-default values go in the URL. */
export function paramsFromQuery(q: WorkItemQuery): Params {
  const join = (v?: string[]) => (v?.length ? v.join(',') : null);
  return {
    tab: q.tab === 'active' ? null : q.tab,
    q: q.q || null,
    category: join(q.categoryId),
    status: join(q.status),
    priority: join(q.priority),
    level: join(q.confidentiality),
    owner: q.ownerId ?? null,
    from: q.dueFrom ?? null,
    to: q.dueTo ?? null,
    closedFrom: q.closedFrom ?? null,
    closedTo: q.closedTo ?? null,
    overdue: q.overdue ? '1' : null,
    sort: q.sort && q.sort !== 'due' ? q.sort : null,
    page: q.page > 1 ? q.page : null,
    size: q.pageSize !== 25 ? q.pageSize : null,
  };
}

export function filterCount(q: WorkItemQuery): number {
  return (q.categoryId?.length ? 1 : 0) + (q.status?.length ? 1 : 0) + (q.priority?.length ? 1 : 0) + (q.confidentiality?.length ? 1 : 0)
    + (q.ownerId ? 1 : 0) + (q.dueFrom || q.dueTo ? 1 : 0) + (q.closedFrom || q.closedTo ? 1 : 0) + (q.overdue ? 1 : 0);
}

function isDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
