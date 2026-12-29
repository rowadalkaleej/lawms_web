import { addDays, dueGroup, taskFilterCount, taskParamsFromQuery, taskQueryFromParams } from './task-query';

describe('task query', () => {
  it('reads defaults and ignores bad values', () => {
    const q = taskQueryFromParams({ scope: 'nope', page: '-3', size: '7', from: '2026-13', sort: 'x' });
    expect(q).toMatchObject({ scope: 'mine', page: 1, pageSize: 25, dueFrom: undefined, sort: undefined });
  });

  it('round-trips through the URL, leaving defaults out', () => {
    const q = taskQueryFromParams({ scope: 'review', status: 'todo,in_progress', priority: 'high', nodue: '1', page: '2' });
    const p = taskParamsFromQuery(q);
    expect(p).toMatchObject({ scope: 'review', status: 'todo,in_progress', priority: 'high', nodue: '1', page: 2, size: null, sort: null });
    expect(taskQueryFromParams(p)).toEqual(q);
    expect(taskFilterCount(q)).toBe(3);
  });

  it('round-trips the filters of the dashboard tiles', () => {
    const params = { scope: 'all', category: 'c1,c2', assignee: 'u1', overdue: '1', unassigned: '1', dueWithin: '0', completedFrom: '2026-10-01', completedTo: '2026-12-29' };
    const q = taskQueryFromParams(params);
    expect(q).toMatchObject({ categoryId: ['c1', 'c2'], assigneeId: 'u1', overdue: true, unassigned: true, dueWithin: 0 });
    expect(taskFilterCount(q)).toBe(6);
    expect(taskParamsFromQuery(q)).toMatchObject({ ...params, dueWithin: 0 });
  });

  it('drops bad values of the dashboard filters', () => {
    const none = { overdue: undefined, unassigned: undefined, dueWithin: undefined, completedFrom: undefined, completedTo: undefined, assigneeId: undefined, categoryId: [] };
    for (const dueWithin of ['-1', '366', '1.5', 'soon', '']) {
      const q = taskQueryFromParams({ overdue: 'no', unassigned: '0', dueWithin, completedFrom: '2026-1-1', completedTo: 'today', assignee: '' });
      expect(q).toMatchObject(none);
      expect(taskFilterCount(q)).toBe(0);
    }
  });

  // The links the API puts on the dashboard tiles (lawms_api DashboardService, KpiQueryTests), read like the dashboard page does.
  const open = ['todo', 'in_progress', 'in_review', 'on_hold'];
  it.each([
    ['open_tasks', 'scope=all&status=todo,in_progress,in_review,on_hold', { scope: 'all', status: open }, 1],
    ['tasks_completed', 'scope=all&status=done&completedFrom=2026-10-01&completedTo=2026-12-29',
      { scope: 'all', status: ['done'], completedFrom: '2026-10-01', completedTo: '2026-12-29', dueFrom: undefined, dueTo: undefined }, 2],
    ['overdue_tasks', 'scope=all&overdue=true&category=c1&assignee=u1', { scope: 'all', status: [], overdue: true, categoryId: ['c1'], assigneeId: 'u1' }, 3],
    ['overdue_tasks (mine)', 'scope=mine&overdue=true', { scope: 'mine', overdue: true, assigneeId: undefined }, 1],
    ['unassigned_tasks', 'scope=unassigned&status=todo,in_progress,in_review,on_hold&unassigned=true', { scope: 'unassigned', status: open, unassigned: true }, 2],
    ['due_soon', 'scope=all&dueWithin=7', { scope: 'all', status: [], dueWithin: 7 }, 1],
  ])('reads the "%s" tile link', (_, link, expected, filters) => {
    const q = taskQueryFromParams(Object.fromEntries(new URLSearchParams(link)));
    expect(q).toMatchObject(expected);
    expect(taskFilterCount(q)).toBe(filters);
  });

  it('groups by due date for the phone list', () => {
    const today = '2026-12-15';
    expect(dueGroup({ status: 'todo', dueDate: '2026-12-14', overdue: true }, today)).toBe('overdue');
    expect(dueGroup({ status: 'todo', dueDate: today, overdue: false }, today)).toBe('today');
    expect(dueGroup({ status: 'todo', dueDate: addDays(today, 7), overdue: false }, today)).toBe('week');
    expect(dueGroup({ status: 'todo', dueDate: addDays(today, 8), overdue: false }, today)).toBe('later');
    expect(dueGroup({ status: 'todo', dueDate: null, overdue: false }, today)).toBe('none');
    expect(dueGroup({ status: 'done', dueDate: null, overdue: false }, today)).toBe('done');
  });
});
