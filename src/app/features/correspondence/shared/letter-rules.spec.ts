import ar from '../../../core/i18n/ar.json';
import { LetterAction, LetterDetail, LetterStatus } from '../data/correspondence.models';
import {
  RegisterForm, actionLabel, asksFinalAnswer, closeNeedsReason, daysBetween, directionOf, letterActions, letterThread, nextStep, partyLabel, registerProblems, reopenProblem, replyKind,
} from './letter-rules';

const letter = (p: Partial<LetterDetail>): LetterDetail => ({
  id: 'a', reference: 'COR-2026-0002', type: 'incoming', direction: 'received', status: 'registered', subject: 'Subject', party: 'Party', partyReference: null,
  letterDate: '2026-12-01', summary: null, confidentiality: 'internal', responsible: null, createdBy: null, createdAtUtc: '', updatedAtUtc: null,
  workItem: null, task: null, replyTo: null, replies: [], reply: { required: false, dueDate: null, overdue: false, answeredAtUtc: null },
  approval: { required: false, approver: null, waitingSinceUtc: null, approvedAtUtc: null, lastNote: null }, sentOn: null, statusReason: null,
  followUps: [], attachmentsCount: 1, archived: null, allowedActions: [], version: 1, ...p,
});
const due = (overdue = false) => ({ required: true, dueDate: '2026-12-25', overdue, answeredAtUtc: null });
const outgoing = (p: Partial<LetterDetail>) => letter({ type: 'outgoing', direction: 'sent', approval: { ...letter({}).approval, required: true }, ...p });

describe('letter rules', () => {
  it('names the other party by direction', () => {
    expect(partyLabel('received')).toContain('sender');
    expect(partyLabel('sent')).toContain('recipient');
    expect([directionOf('incoming', 'sent'), directionOf('outgoing', 'received'), directionOf('internal', 'sent')]).toEqual(['received', 'sent', 'sent']);
  });

  it('answers with the matching type in the other direction', () => {
    expect(replyKind({ type: 'incoming', direction: 'received' })).toEqual({ type: 'outgoing', direction: 'sent' });
    expect(replyKind({ type: 'internal', direction: 'received' })).toEqual({ type: 'internal', direction: 'sent' });
    expect(replyKind({ type: 'outgoing', direction: 'sent' })).toEqual({ type: 'incoming', direction: 'received' });
  });

  it('checks the register form', () => {
    const ok: RegisterForm = { type: 'incoming', direction: 'received', subject: 'Abc', party: 'Ab', letterDate: '2026-12-20', replyRequired: true, replyDueDate: '2026-12-25' };
    const today = '2026-12-23';
    expect(registerProblems(ok, today)).toEqual([]);
    expect(registerProblems({ ...ok, type: null }, today)).toEqual(['type']);
    expect(registerProblems({ ...ok, subject: ' a ', party: 'x', letterDate: '2026-12-24' }, today)).toEqual(['subject', 'party', 'letterDate']);
    expect(registerProblems({ ...ok, replyDueDate: '2026-12-19' }, today)).toEqual(['replyDueDate']);
    // A letter we send may carry a later date and has no reply fields.
    expect(registerProblems({ ...ok, type: 'outgoing', letterDate: '2026-12-30', replyDueDate: '' }, today)).toEqual([]);
  });

  it('asks for the final answer only while the original waits for one', () => {
    const reply = (status: LetterStatus) => outgoing({ replyTo: { id: 'o', reference: 'COR-2026-0001', subject: '', type: 'incoming', direction: 'received', status } });
    expect(['registered', 'in_progress', 'responded', 'closed', 'cancelled'].map((s) => asksFinalAnswer(reply(s as LetterStatus)))).toEqual([true, true, false, false, false]);
    expect(asksFinalAnswer(outgoing({}))).toBe(false);
  });

  it('reopens only with a reason and either a later reply date or "no reply needed"', () => {
    const form = { reason: 'They asked again', noReply: false, date: '2026-12-30' };
    expect(reopenProblem(form, '2026-12-23')).toBe(false);
    expect(reopenProblem({ ...form, date: '' }, '2026-12-23')).toBe(true);
    expect(reopenProblem({ ...form, date: '2026-12-22' }, '2026-12-23')).toBe(true);
    expect(reopenProblem({ ...form, date: '', noReply: true }, '2026-12-23')).toBe(false);
    expect(reopenProblem({ ...form, reason: ' ' }, '2026-12-23')).toBe(true);
  });

  it('needs a reason to close only without the reply that was due', () => {
    expect(closeNeedsReason(letter({ reply: due() }))).toBe(true);
    expect(closeNeedsReason(letter({}))).toBe(false);
    expect(closeNeedsReason(letter({ status: 'responded', reply: { ...due(), answeredAtUtc: '2026-12-22T08:00:00Z' } }))).toBe(false);
  });

  it('has one main action that fits the state and never drops an allowed one', () => {
    const received: LetterAction[] = ['edit', 'start', 'reply', 'close', 'cancel', 'change_deadline'];
    expect(letterActions(letter({ reply: due(), allowedActions: received })).primary).toBe('reply');
    expect(letterActions(letter({ allowedActions: received })).primary).toBe('start');
    expect(letterActions(letter({ status: 'responded', allowedActions: ['reply', 'close'] })).primary).toBe('close');
    expect(letterActions(outgoing({ status: 'draft', allowedActions: ['submit', 'edit'] })).primary).toBe('submit');
    expect(letterActions(outgoing({ status: 'approved', allowedActions: ['mark_sent', 'recall'] })).primary).toBe('mark_sent');
    expect(letterActions(letter({ status: 'closed', allowedActions: ['reopen', 'archive', 'reply'] }))).toEqual({ primary: null, menu: ['reply', 'reopen', 'archive'] });
    expect(letterActions(letter({ allowedActions: ['decide'] }))).toEqual({ primary: null, menu: [] });
    const { primary, menu } = letterActions(letter({ allowedActions: received }));
    expect([primary, ...menu].sort()).toEqual([...received].sort());
  });

  it('says what is next', () => {
    const key = (l: LetterDetail) => nextStep(l)?.key.split('.').pop() ?? null;
    expect(key(letter({ reply: due() }))).toBe('replyDue');
    expect(nextStep(letter({ reply: due(true) }))).toMatchObject({ key: 'correspondence.next.replyLate', tone: 'late', date: '2026-12-25' });
    expect(key(letter({}))).toBe('noReply');
    expect(key(letter({ status: 'responded' }))).toBe('answered');
    expect(key(outgoing({ status: 'draft', attachmentsCount: 0 }))).toBe('addFile');
    expect(key(outgoing({ status: 'draft' }))).toBe('submit');
    expect(key(letter({ type: 'internal', direction: 'sent', status: 'draft' }))).toBe('submit');   // Q10: internal letters need approval too
    expect(nextStep(outgoing({ status: 'in_approval' }))).toMatchObject({ key: 'correspondence.next.waitingApproval', person: 'approver' });
    expect(key(outgoing({ status: 'approved' }))).toBe('send');
    expect(key(letter({ status: 'cancelled' }))).toBeNull();
    expect(key(letter({ status: 'closed' }))).toBeNull();
  });

  it('treats a reopened letter that was answered as needing nothing until a new date is set', () => {
    const l = letter({ status: 'in_progress', reply: { ...due(), answeredAtUtc: '2026-12-22T08:00:00Z' }, allowedActions: ['reply', 'close', 'change_deadline'] });
    expect(nextStep(l)).toEqual({ key: 'correspondence.next.reopened', tone: 'info' });
    expect(letterActions(l).primary).toBe('close');
  });

  it('calls the reply to our own letter "register the answer"', () => {
    expect(actionLabel('reply', 'received')).toBe('correspondence.actions.reply');
    expect(actionLabel('reply', 'sent')).toBe('correspondence.actions.register_answer');
    expect(actionLabel('close', 'sent')).toBe('correspondence.actions.close');
    expect(ar.correspondence.actions.register_answer).toBeTruthy();
  });

  it('orders the thread oldest first and marks the open letter', () => {
    const ref = (reference: string) => ({ id: reference, reference, subject: '', type: 'outgoing' as const, direction: 'sent' as const, status: 'sent' as const });
    const t = letterThread(letter({ replyTo: ref('COR-2026-0001'), replies: [ref('COR-2026-0009'), ref('COR-2026-0004')] }));
    expect(t.map((x) => x.reference)).toEqual(['COR-2026-0001', 'COR-2026-0002', 'COR-2026-0004', 'COR-2026-0009']);
    expect(t.filter((x) => x.current).map((x) => x.reference)).toEqual(['COR-2026-0002']);
  });

  it('counts days across a month end', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-12-23', '2026-12-20')).toBe(-3);
  });

  it('has a label for every action, status and history entry the API sends', () => {
    const c = ar.correspondence as unknown as Record<string, Record<string, string>>;
    const actions: LetterAction[] = [
      'edit', 'change_deadline', 'start', 'reply', 'close', 'reopen', 'submit', 'recall', 'mark_sent', 'cancel', 'change_responsible', 'link', 'create_follow_up',
      'archive', 'unarchive',
    ];
    expect(actions.filter((a) => !c['actions'][a])).toEqual([]);
    const kinds = ['registered', 'details_changed', 'started', 'replied', 'submitted', 'approved', 'returned', 'recalled', 'sent', 'answered', 'closed', 'reopened',
      'cancelled', 'responsible_changed', 'deadline_changed', 'linked', 'attachment_added', 'attachment_renamed', 'attachment_removed', 'attachment_restored', 'follow_up_created',
      'archived', 'unarchived', 'routing_sent', 'routing_completed', 'routing_returned', 'routing_cancelled'];
    expect(kinds.filter((k) => !c['activity'][k])).toEqual([]);
  });
});
