import { documentFilterCount, documentParamsFromQuery, documentQueryFromParams } from './document-query';

const ID = '0d0f1f52-1111-4222-8333-444455556666';

describe('document list query', () => {
  it('reads defaults and drops unknown values', () => {
    const q = documentQueryFromParams({ tab: 'nope', category: 'x', linkedTo: 'user', workItem: '1', from: '1/2/2026', sort: 'size', page: '-2', size: '7', q: '  ', onHold: '1' });
    expect(q).toEqual({
      tab: 'all', categoryId: undefined, linkedTo: undefined, workItemId: undefined, onHold: undefined, approved: undefined, from: undefined, to: undefined,
      archived: undefined, q: undefined, sort: undefined, page: 1, pageSize: 25,
    });
  });

  it('round-trips through the URL, leaving defaults out', () => {
    const q = documentQueryFromParams({
      tab: 'mine', category: ID, linkedTo: 'none', workItem: ID, onHold: 'true', approved: 'true', from: '2026-12-01', to: '2026-12-31', archived: 'true', q: 'lease',
      sort: 'title', page: '3', size: '50',
    });
    expect(q).toMatchObject({ tab: 'mine', linkedTo: 'none', onHold: true, approved: true, archived: true, sort: 'title', page: 3, pageSize: 50 });
    expect(documentQueryFromParams(documentParamsFromQuery(q))).toEqual(q);
    expect(Object.values(documentParamsFromQuery(documentQueryFromParams({}))).every((v) => v === null)).toBe(true);
  });

  it('cuts a search the API would refuse', () => {
    expect(documentQueryFromParams({ q: 'x'.repeat(150) }).q).toHaveLength(100);
  });

  it('counts the filters behind the button; a period is one, category and search are not counted', () => {
    expect(documentFilterCount(documentQueryFromParams({ category: ID, q: 'x' }))).toBe(0);
    expect(documentFilterCount(documentQueryFromParams({ linkedTo: 'task', from: '2026-12-01', to: '2026-12-31', onHold: 'true', approved: 'true' }))).toBe(4);
  });
});
