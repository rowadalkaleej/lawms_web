import { PurposeMeta } from '../data/inbox.models';
import { INSTRUCTIONS_MAX, sendProblems } from './send-routing.dialog';

const rule = (p: Partial<PurposeMeta>): PurposeMeta => ({
  key: 'action', nameEn: '', nameAr: '', singleRecipient: false, allowsDue: true, ackDefault: false, ackFixed: false, opensPending: true, needsInstructions: false, ...p,
});

describe('send routing checks', () => {
  it('needs a purpose and a recipient', () => {
    expect(sendProblems(null, 1, 20, '', 0, false, false)).toEqual(['inbox.send.pickPurpose']);
    expect(sendProblems(rule({}), 0, 20, '', 0, false, false)).toEqual(['inbox.send.pickRecipient']);
    expect(sendProblems(rule({}), 2, 20, '', 0, false, false)).toEqual([]);
  });

  it('limits recipients: one for delegation and transfer, the admin maximum otherwise', () => {
    expect(sendProblems(rule({ key: 'transfer', singleRecipient: true }), 2, 20, '', 0, false, false)).toContain('inbox.send.tooMany');
    expect(sendProblems(rule({}), 21, 20, '', 0, false, false)).toContain('inbox.send.tooMany');
  });

  it('requires instructions where the purpose needs them, and caps their length', () => {
    expect(sendProblems(rule({ key: 'coordination', needsInstructions: true }), 1, 20, '  a ', 0, false, false)).toContain('inbox.send.instructionsRequired');
    expect(sendProblems(rule({}), 1, 20, 'x'.repeat(INSTRUCTIONS_MAX + 1), 0, false, false)).toContain('inbox.send.instructionsTooLong');
  });

  it('blocks refused people and unconfirmed additions to a confidential record', () => {
    expect(sendProblems(rule({}), 2, 20, '', 1, false, false)).toContain('inbox.send.removeRefused');
    expect(sendProblems(rule({}), 1, 20, '', 0, true, false)).toContain('inbox.send.confirmAdd');
    expect(sendProblems(rule({}), 1, 20, '', 0, true, true)).toEqual([]);
  });
});
