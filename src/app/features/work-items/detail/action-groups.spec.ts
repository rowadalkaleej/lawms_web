import { groupActions } from './action-groups';

describe('work item header actions', () => {
  it('shows only what the server allows, with one main button', () => {
    const g = groupActions(new Set(['start', 'close', 'edit', 'post_update', 'delete']));
    expect(g.primary).toBe('start');
    expect(g.secondary).toEqual(['close', 'post_update', 'edit']);
    expect(g.more).toEqual(['delete']);
  });

  it('puts approving first for the approver', () => {
    expect(groupActions(new Set(['approve_closure', 'reject_closure', 'withdraw_closure'])).primary).toBe('approve_closure');
    expect(groupActions(new Set(['hold', 'close'])).primary).toBe('close');
  });

  it('folds "who can see it" into "people and access" when both are allowed', () => {
    expect(groupActions(new Set(['manage_people', 'change_confidentiality'])).more).toEqual(['manage_people']);
    expect(groupActions(new Set(['change_confidentiality'])).more).toEqual(['change_confidentiality']);
  });

  it('has nothing for a read-only viewer', () => {
    expect(groupActions(new Set(['comment']))).toEqual({ primary: null, secondary: [], more: [] });
  });
});
