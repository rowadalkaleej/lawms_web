import { LetterAction, LetterDetail, LetterDirection, LetterRef, LetterType } from '../data/correspondence.models';

/** Incoming is always received, outgoing always sent; internal is chosen (Q5). */
export function directionOf(type: LetterType, chosen: LetterDirection): LetterDirection {
  return type === 'incoming' ? 'received' : type === 'outgoing' ? 'sent' : chosen;
}

/** The other party is the sender of a letter we got and the recipient of one we send. */
export function partyLabel(direction: LetterDirection): string {
  return direction === 'received' ? 'correspondence.fields.sender' : 'correspondence.fields.recipient';
}

/** Type and direction of the reply to a letter: outgoing answers incoming, internal answers internal (03-design §6). */
export function replyKind(original: Pick<LetterRef, 'type' | 'direction'>): { type: LetterType; direction: LetterDirection } {
  const direction: LetterDirection = original.direction === 'received' ? 'sent' : 'received';
  return { type: original.type === 'internal' ? 'internal' : direction === 'sent' ? 'outgoing' : 'incoming', direction };
}

export interface RegisterForm {
  type: LetterType | null; direction: LetterDirection; subject: string; party: string; letterDate: string; replyRequired: boolean; replyDueDate: string;
}
export type RegisterProblem = 'type' | 'subject' | 'party' | 'letterDate' | 'replyDueDate';

/** What still stops the register form (the server checks the same rules again). */
export function registerProblems(f: RegisterForm, today: string): RegisterProblem[] {
  if (!f.type) return ['type'];
  const received = directionOf(f.type, f.direction) === 'received';
  const out: RegisterProblem[] = [];
  if (f.subject.trim().length < 3) out.push('subject');
  if (f.party.trim().length < 2) out.push('party');
  if (!f.letterDate || (received && f.letterDate > today)) out.push('letterDate');
  if (received && f.replyRequired && (!f.replyDueDate || f.replyDueDate < f.letterDate)) out.push('replyDueDate');
  return out;
}

/** "This is the final answer" is asked only on a reply whose original still waits for one (Q12). */
export function asksFinalAnswer(l: Pick<LetterDetail, 'direction' | 'replyTo'>): boolean {
  return l.direction === 'sent' && !!l.replyTo && ['registered', 'in_progress'].includes(l.replyTo.status);
}

/** Closing needs a reason only when a reply was required and none was sent (CR6). */
export function closeNeedsReason(l: Pick<LetterDetail, 'reply' | 'status'>): boolean {
  return l.reply.required && !l.reply.answeredAtUtc && l.status !== 'responded';
}

/** What still stops the reopen dialog: a reason, and a reply date from today on unless no reply is needed (D2). */
export function reopenProblem(f: { reason: string; noReply: boolean; date: string }, today: string): boolean {
  return f.reason.trim().length < 3 || (!f.noReply && (!f.date || f.date < today));
}

const MENU_ORDER: readonly LetterAction[] = [
  'reply', 'mark_sent', 'submit', 'start', 'close', 'edit', 'recall', 'create_follow_up', 'change_deadline', 'change_responsible', 'link',
  'reopen', 'unarchive', 'archive', 'cancel',
];

/** One main button that fits where the letter stands; everything else the server allows goes in the menu. `decide` has its own bar. */
export function letterActions(l: Pick<LetterDetail, 'direction' | 'status' | 'reply' | 'allowedActions'>): { primary: LetterAction | null; menu: LetterAction[] } {
  const allowed = new Set(l.allowedActions);
  const order: LetterAction[] =
    l.direction === 'sent' ? ['mark_sent', 'submit']
    : l.status === 'responded' ? ['close']
    : l.status === 'registered' || l.status === 'in_progress' ? (l.reply.required && !l.reply.answeredAtUtc ? ['reply', 'start', 'close'] : ['start', 'close'])
    : [];
  const primary = order.find((a) => allowed.has(a)) ?? null;
  return { primary, menu: MENU_ORDER.filter((a) => allowed.has(a) && a !== primary) };
}

/** Label of an action: on a letter we sent, "reply" registers the answer that came back. */
export function actionLabel(a: LetterAction, direction: LetterDirection): string {
  return `correspondence.actions.${a === 'reply' && direction === 'sent' ? 'register_answer' : a}`;
}

export type NextTone = 'info' | 'warn' | 'late' | 'done';
export interface NextStep { key: string; tone: NextTone; date?: string; person?: 'approver'; }

/** The one line that says what is next on a letter; null when there is nothing to say (cancelled, archived). */
export function nextStep(l: Pick<LetterDetail, 'direction' | 'status' | 'reply' | 'approval' | 'attachmentsCount' | 'type' | 'archived'>): NextStep | null {
  if (l.archived || l.status === 'cancelled') return null;
  const k = (key: string) => `correspondence.next.${key}`;
  if (l.direction === 'received') {
    if (l.status === 'responded') return { key: k('answered'), tone: 'done' };
    if (l.status === 'closed') return null;
    // Reopened after its answer went out: nothing is due until a new reply date is set.
    if (l.reply.answeredAtUtc) return { key: k('reopened'), tone: 'info' };
    if (!l.reply.required || !l.reply.dueDate) return { key: k('noReply'), tone: 'info' };
    return l.reply.overdue ? { key: k('replyLate'), tone: 'late', date: l.reply.dueDate } : { key: k('replyDue'), tone: 'info', date: l.reply.dueDate };
  }
  switch (l.status) {
    case 'draft':
      if (!l.attachmentsCount) return { key: k('addFile'), tone: 'warn' };
      return { key: k('submit'), tone: 'info' };
    case 'in_approval': return { key: k('waitingApproval'), tone: 'info', person: 'approver' };
    case 'approved': return { key: k('send'), tone: 'done' };
    case 'sent': return { key: k('sent'), tone: 'done' };
    default: return null;
  }
}

/** Original, this letter, then its replies: oldest first. */
export function letterThread(l: LetterDetail): (LetterRef & { current: boolean })[] {
  const self = { id: l.id, reference: l.reference, subject: l.subject, type: l.type, direction: l.direction, status: l.status, current: true };
  const replies = [...l.replies].sort((a, b) => a.reference.localeCompare(b.reference));
  return [...(l.replyTo ? [{ ...l.replyTo, current: false }] : []), self, ...replies.map((r) => ({ ...r, current: false }))];
}

/** Whole days from one yyyy-MM-dd date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
