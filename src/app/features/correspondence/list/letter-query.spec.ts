import { letterFilterCount, letterParamsFromQuery, letterQueryFromParams } from './letter-query';

const ID = '0d0f1f52-1111-4222-8333-444455556666';

describe('letter list query', () => {
  it('reads defaults and drops unknown values', () => {
    const q = letterQueryFromParams({ tab: 'nope', type: 'fax', status: 'draft,bogus', from: '1/2/2026', responsible: 'x', sort: 'size', page: '-2', size: '7', q: '  ' });
    expect(q).toEqual({
      tab: 'mine', type: undefined, status: ['draft'], responsibleId: undefined, workItemId: undefined, from: undefined, to: undefined,
      overdue: undefined, archived: undefined, q: undefined, sort: undefined, page: 1, pageSize: 25,
    });
  });

  it('round-trips through the URL, leaving defaults out', () => {
    const q = letterQueryFromParams({
      tab: 'reply', type: 'incoming', status: 'registered,in_progress', responsible: ID, workItem: ID, from: '2026-12-01', to: '2026-12-31', overdue: 'true',
      archived: 'true', q: 'supply', sort: 'due', page: '3', size: '50',
    });
    expect(letterQueryFromParams(letterParamsFromQuery(q))).toEqual(q);
    expect(Object.values(letterParamsFromQuery(letterQueryFromParams({}))).every((v) => v === null)).toBe(true);
  });

  it('counts the filters behind the button; a period is one, type and search are not counted', () => {
    expect(letterFilterCount(letterQueryFromParams({ type: 'incoming', q: 'x' }))).toBe(0);
    expect(letterFilterCount(letterQueryFromParams({ status: 'draft', from: '2026-12-01', to: '2026-12-31', overdue: 'true' }))).toBe(3);
  });
});
