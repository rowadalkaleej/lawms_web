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
