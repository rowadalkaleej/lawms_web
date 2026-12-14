import { defaultFilter, filterFromQuery, filterToQuery, rangeDays, rangeError, rangeToUtc } from './audit-filter';

describe('audit filter', () => {
  const now = new Date(2026, 11, 14, 15, 30);

  it('defaults to the last 7 days, today included', () => {
    expect(defaultFilter(now)).toEqual({ from: '2026-12-08', to: '2026-12-14' });
    expect(rangeDays('2026-12-08', '2026-12-14')).toBe(7);
  });

  it('allows at most 92 days', () => {
    expect(rangeError('2026-09-14', '2026-12-14')).toBeNull(); // 92 days
    expect(rangeDays('2026-09-14', '2026-12-14')).toBe(92);
    expect(rangeError('2026-09-13', '2026-12-14')).toBe('tooLong');
    expect(rangeError('2026-12-14', '2026-12-13')).toBe('order');
    expect(rangeError('', '2026-12-13')).toBe('missing');
    expect(rangeError('2026-02-30', '2026-03-01')).toBe('missing');
  });

  it('sends a half-open UTC range ending at the start of the day after "to"', () => {
    const { from, to } = rangeToUtc('2026-12-08', '2026-12-14');
    expect(new Date(from).getTime()).toBe(new Date(2026, 11, 8).getTime());
    expect(new Date(to).getTime()).toBe(new Date(2026, 11, 15).getTime());
  });

  it('round-trips through the URL and ignores bad values', () => {
    const f = { from: '2026-12-01', to: '2026-12-10', module: 'Identity', outcome: 'Failure' as const, search: 'login' };
    expect(filterFromQuery(filterToQuery(f), now)).toEqual(f);
    expect(filterToQuery({ from: '2026-12-01', to: '2026-12-10' })['module']).toBeNull();
    const bad = filterFromQuery({ from: 'yesterday', outcome: 'Maybe', userId: 'u2' }, now);
    expect(bad).toEqual({ from: '2026-12-08', to: '2026-12-14', userId: 'u2' });
  });
});
