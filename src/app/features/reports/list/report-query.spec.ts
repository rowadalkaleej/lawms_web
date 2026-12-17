import { reportParamsFromQuery, reportQueryFromParams } from './reports-list.component';

describe('report list query', () => {
  it('reads defaults and ignores bad values', () => {
    const q = reportQueryFromParams({ tab: 'nope', status: 'draft,bogus', page: '-2', size: '7' });
    expect(q).toMatchObject({ tab: 'mine', status: ['draft'], page: 1, pageSize: 25, includeArchived: undefined });
  });

  it('drops an empty status filter', () => {
    expect(reportQueryFromParams({ status: 'bogus' }).status).toBeUndefined();
  });

  it('round-trips through the URL, leaving defaults out', () => {
    const q = reportQueryFromParams({ tab: 'decide', status: 'in_approval,approved', archived: 'true', sort: 'due', page: '3', size: '50' });
    const p = reportParamsFromQuery(q);
    expect(p).toMatchObject({ tab: 'decide', status: 'in_approval,approved', archived: 'true', sort: 'due', page: 3, size: 50 });
    expect(reportQueryFromParams(p)).toEqual(q);
    expect(reportParamsFromQuery(reportQueryFromParams({}))).toMatchObject({ tab: null, status: null, page: null, size: null });
  });
});
