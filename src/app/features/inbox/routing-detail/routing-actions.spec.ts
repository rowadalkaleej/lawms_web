import { historyText } from '../record/routing-history.component';
import { RoutingHistoryRow } from '../data/inbox.models';
import { routingActionGroups } from './routing-detail.component';

describe('routing actions and history', () => {
  it('puts acknowledge first, then the rest, and cancel in More', () => {
    expect(routingActionGroups(['complete', 'acknowledge', 'return', 'forward'])).toEqual({ primary: 'acknowledge', secondary: ['complete', 'return', 'forward'], more: [] });
    expect(routingActionGroups(['cancel'])).toEqual({ primary: null, secondary: [], more: ['cancel'] });
    expect(routingActionGroups([])).toEqual({ primary: null, secondary: [], more: [] });
  });

  it('hides texts the viewer may not read', () => {
    const row = { response: 'Done', reason: null, instructions: 'Please', textHidden: false } as RoutingHistoryRow;
    expect(historyText(row)).toBe('Done');
    expect(historyText({ ...row, response: null })).toBe('Please');
    expect(historyText({ ...row, textHidden: true })).toBeNull();
  });
});
