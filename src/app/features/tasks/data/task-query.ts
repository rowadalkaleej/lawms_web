import { Params } from '@angular/router';
import { SCOPES, TaskQuery, TaskScope, TaskSort } from './task.models';

const SORTS: readonly TaskSort[] = ['due', '-due', 'priority', '-updated', 'reference'];
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).filter(Boolean);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const isOn = (v: unknown): boolean => v === '1' || v === 'true';
/** Days ahead for "due within"; the API accepts up to a year. */
export const DUE_WITHIN_MAX = 365;
export function dueWithinDays(v: unknown): number | undefined {
  return typeof v === 'string' && /^\d{1,3}$/.test(v) && Number(v) <= DUE_WITHIN_MAX ? Number(v) : undefined;
}

/** The task list query kept in the URL, so links, reload and back show the same list. */
export function taskQueryFromParams(p: Params): TaskQuery {
  const scope = SCOPES.includes(p['scope']) ? (p['scope'] as TaskScope) : 'mine';
  const size = Number.parseInt(p['size'] ?? '25', 10);
  return {
    scope,
    q: typeof p['q'] === 'string' && p['q'].trim() ? p['q'].trim().slice(0, 100) : undefined,
    status: list(p['status']),
    priority: list(p['priority']),
    typeId: list(p['type']),
    categoryId: list(p['category']),
    assigneeId: typeof p['assignee'] === 'string' && p['assignee'] ? p['assignee'] : undefined,
    dueFrom: isDate(p['from']) ? p['from'] : undefined,
    dueTo: isDate(p['to']) ? p['to'] : undefined,
    noDueDate: p['nodue'] === '1' || undefined,
    overdue: isOn(p['overdue']) || undefined,
    unassigned: isOn(p['unassigned']) || undefined,
    dueWithin: dueWithinDays(p['dueWithin']),
    completedFrom: isDate(p['completedFrom']) ? p['completedFrom'] : undefined,
    completedTo: isDate(p['completedTo']) ? p['completedTo'] : undefined,
    archived: p['archived'] === '1' || undefined,
    sort: SORTS.includes(p['sort']) ? (p['sort'] as TaskSort) : undefined,
    page: Math.max(1, Number.parseInt(p['page'] ?? '1', 10) || 1),
    pageSize: [10, 25, 50, 100].includes(size) ? size : 25,
  };
}

export function taskParamsFromQuery(q: TaskQuery): Params {
  const join = (v?: string[]) => (v?.length ? v.join(',') : null);
  return {
    scope: q.scope === 'mine' ? null : q.scope, q: q.q || null, status: join(q.status), priority: join(q.priority), type: join(q.typeId),
    category: join(q.categoryId), assignee: q.assigneeId ?? null,
    from: q.dueFrom ?? null, to: q.dueTo ?? null, nodue: q.noDueDate ? '1' : null,
    overdue: q.overdue ? '1' : null, unassigned: q.unassigned ? '1' : null, dueWithin: q.dueWithin ?? null,
    completedFrom: q.completedFrom ?? null, completedTo: q.completedTo ?? null, archived: q.archived ? '1' : null,
    sort: q.sort && q.sort !== 'due' ? q.sort : null, page: q.page > 1 ? q.page : null, size: q.pageSize !== 25 ? q.pageSize : null,
  };
}

export function taskFilterCount(q: TaskQuery): number {
  return (q.status?.length ? 1 : 0) + (q.priority?.length ? 1 : 0) + (q.typeId?.length ? 1 : 0) + (q.dueFrom || q.dueTo ? 1 : 0)
    + (q.noDueDate ? 1 : 0) + (q.archived ? 1 : 0) + (q.categoryId?.length ? 1 : 0) + (q.assigneeId ? 1 : 0) + (q.overdue ? 1 : 0)
    + (q.unassigned ? 1 : 0) + (q.dueWithin !== undefined ? 1 : 0) + (q.completedFrom || q.completedTo ? 1 : 0);
}

export type DueGroup = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done';

/** Phone list groups (design row 12 A): overdue, today, this week, later, no date; finished tasks last. */
export function dueGroup(t: { status: string; dueDate: string | null; overdue: boolean }, today: string): DueGroup {
  if (t.status === 'done' || t.status === 'cancelled') return 'done';
  if (t.overdue) return 'overdue';
  if (!t.dueDate) return 'none';
  if (t.dueDate === today) return 'today';
  return t.dueDate <= addDays(today, 7) ? 'week' : 'later';
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
