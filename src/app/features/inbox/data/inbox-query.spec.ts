import { defaultTab, inboxFilterCount, inboxParamsFromQuery, inboxQueryFromParams, tabCount } from './inbox-query';
import { InboxCounts } from './inbox.models';

const counts = (c: Partial<InboxCounts>): InboxCounts => ({ pending: 0, information: 0, reviewsApprovals: 0, awaiting: 0, returned: 0, overdue: 0, badge: 0, ...c });

describe('inbox query', () => {
  it('reads defaults and drops unknown values', () => {
    const q = inboxQueryFromParams({ tab: 'nope', purpose: 'action,review', kind: 'invoice', sort: 'x', page: '-1', pageSize: '7' });
    expect(q).toMatchObject({ tab: 'pending', tabGiven: false, purpose: ['action'], kind: undefined, sort: undefined, page: 1, pageSize: 25 });
  });

  it('round-trips through the URL and counts filters', () => {
    const q = inboxQueryFromParams({ tab: 'awaiting', purpose: 'action,response', kind: 'task', overdue: 'true', q: ' RT-2026 ', page: '2' });
    expect(q.tabGiven).toBe(true);
    const p = inboxParamsFromQuery(q);
    expect(p).toMatchObject({ tab: 'awaiting', purpose: 'action,response', kind: 'task', overdue: 'true', q: 'RT-2026', page: 2, pageSize: null });
    expect(inboxQueryFromParams(p)).toEqual(q);
    expect(inboxFilterCount(q)).toBe(3);
  });

  it('keeps every kind of record that can be routed', () => {
    for (const kind of ['work_item', 'task', 'report', 'correspondence', 'document']) expect(inboxQueryFromParams({ kind }).kind).toBe(kind);
  });

  it('shows counts only on the tabs that have one', () => {
    const c = counts({ pending: 3, reviewsApprovals: 2, returned: 1 });
    expect(tabCount(c, 'pending')).toBe(3);
    expect(tabCount(c, 'reviews')).toBe(2);
    expect(tabCount(c, 'sent')).toBeNull();
    expect(tabCount(null, 'pending')).toBeNull();
  });

  it('opens the first non-empty of pending, information, reviews', () => {
    expect(defaultTab(counts({ pending: 1, information: 4 }))).toBe('pending');
    expect(defaultTab(counts({ information: 4 }))).toBe('information');
    expect(defaultTab(counts({ reviewsApprovals: 1 }))).toBe('reviews');
    expect(defaultTab(counts({}))).toBe('pending');
  });
});
