import { filterCount, paramsFromQuery, queryFromParams } from './list-state';

describe('work item list URL state', () => {
  it('defaults to the active tab, first page, 25 rows', () => {
    const q = queryFromParams({});
    expect(q.tab).toBe('active');
    expect(q.page).toBe(1);
    expect(q.pageSize).toBe(25);
    expect(filterCount(q)).toBe(0);
  });

  it('round-trips every filter through the URL', () => {
    const params = { tab: 'mine', q: 'lease', category: 'c1,c2', status: 'open', priority: 'high,urgent', level: 'restricted',
      owner: 'u1', from: '2026-12-01', to: '2026-12-31', overdue: '1', sort: 'priority', page: '3', size: '50' };
    const q = queryFromParams(params);
    expect(q.categoryId).toEqual(['c1', 'c2']);
    expect(q.priority).toEqual(['high', 'urgent']);
    expect(q.overdue).toBe(true);
    expect(filterCount(q)).toBe(7);
    expect(paramsFromQuery(q)).toEqual({ ...params, page: 3, size: 50 });
  });

  it('drops bad values and keeps defaults out of the URL', () => {
    const q = queryFromParams({ tab: 'secret', sort: 'drop table', page: '-4', size: '7', from: 'yesterday', q: '   ' });
    expect(q).toMatchObject({ tab: 'active', sort: undefined, page: 1, pageSize: 25, dueFrom: undefined, q: undefined });
    expect(Object.values(paramsFromQuery(q)).every((v) => v === null)).toBe(true);
  });

  it('cuts very long searches', () => {
    expect(queryFromParams({ q: 'x'.repeat(300) }).q?.length).toBe(100);
  });
});
