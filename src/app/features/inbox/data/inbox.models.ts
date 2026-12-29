import { UserReference } from '../../admin/admin.models';
import { Priority } from '../../../core/notifications/notifications.models';

export type { PagedResult, PersonOption } from '../../work-items/data/work-item.models';

/** Feature 07 (05-api §1–§3). */
export type RoutingPurpose = 'action' | 'response' | 'coordination' | 'information' | 'delegation' | 'transfer';
export type RoutingStatus = 'received' | 'in_action' | 'completed' | 'returned' | 'cancelled';
export type RoutingAction = 'acknowledge' | 'start' | 'complete' | 'mark_read' | 'return' | 'forward' | 'cancel' | 'resend' | 'open_record';
export type SubjectKind = 'work_item' | 'task' | 'report' | 'correspondence' | 'document';
/** Records with a routing history of their own; reports show who got them on the report page. */
export type HistoryKind = Exclude<SubjectKind, 'report'>;
export const SUBJECT_KINDS: readonly SubjectKind[] = ['work_item', 'task', 'report', 'correspondence', 'document'];
/** Server tabs; "reviews" (pending reviews and approvals) and "sent" have their own calls. */
export type InboxTab = 'pending' | 'information' | 'awaiting' | 'returned' | 'completed' | 'received';
export type PageTab = InboxTab | 'reviews' | 'sent';
export type RecipientState = 'ok' | 'will_be_added' | 'refused';

export const PURPOSES: readonly RoutingPurpose[] = ['action', 'response', 'coordination', 'information', 'delegation', 'transfer'];
export const PAGE_TABS: readonly PageTab[] = ['pending', 'information', 'reviews', 'awaiting', 'returned', 'sent', 'completed'];

export interface RoutingSubject { kind: SubjectKind; id: string; reference: string; title: string | null; confidentiality: string; link: string; }

export interface InboxRow {
  id: string; reference: string; purpose: RoutingPurpose; status: RoutingStatus; priority: Priority; subject: RoutingSubject;
  direction: 'in' | 'out'; otherParty: UserReference | null; instructionsPreview: string | null; dueDate: string | null; overdue: boolean;
  requiresAck: boolean; acknowledgedAt: string | null; createdAt: string; finishedAt: string | null; hasParent: boolean; childCount: number;
  allowedActions: RoutingAction[]; version: number;
}

export interface RoutingLink { id: string; reference: string; purpose: RoutingPurpose; from: UserReference | null; to: UserReference | null; status: RoutingStatus; }

export interface RoutingDetail {
  id: string; reference: string; purpose: RoutingPurpose; status: RoutingStatus; priority: Priority; subject: RoutingSubject; direction: 'in' | 'out';
  from: UserReference | null; to: UserReference | null; instructions: string | null; response: string | null; returnReason: string | null;
  cancelReason: string | null; cancelCause: string | null; dueDate: string | null; overdue: boolean; requiresAck: boolean; createdAt: string;
  acknowledgedAt: string | null; startedAt: string | null; finishedAt: string | null; finishedBy: UserReference | null; parent: RoutingLink | null;
  children: RoutingLink[]; resentFrom: RoutingLink | null; allowedActions: RoutingAction[]; version: number;
}

export interface SentRecipient { routingId: string; reference: string; person: UserReference | null; status: RoutingStatus; }
export interface SentRow {
  sendId: string; purpose: RoutingPurpose; subject: RoutingSubject; createdAt: string; recipients: SentRecipient[];
  openCount: number; completedCount: number; returnedCount: number;
}

export interface RoutingHistoryRow {
  id: string; reference: string; purpose: RoutingPurpose; from: UserReference | null; to: UserReference | null; status: RoutingStatus;
  createdAt: string; acknowledgedAt: string | null; finishedAt: string | null; dueDate: string | null; overdue: boolean;
  subjectKind: SubjectKind | null; subjectReference: string | null; instructions: string | null; response: string | null; reason: string | null;
  textHidden: boolean; parentReference: string | null;
}

export interface InboxCounts { pending: number; information: number; reviewsApprovals: number; awaiting: number; returned: number; overdue: number; badge: number; }

export interface InboxQuery {
  tab: PageTab; purpose?: RoutingPurpose[]; kind?: SubjectKind; priority?: Priority[]; overdue?: boolean; q?: string; sort?: 'due' | 'newest' | 'oldest' | 'priority';
  page: number; pageSize: number;
}

export interface PurposeMeta {
  key: RoutingPurpose; nameEn: string; nameAr: string; singleRecipient: boolean; allowsDue: boolean; ackDefault: boolean; ackFixed: boolean;
  opensPending: boolean; needsInstructions: boolean;
}
export interface InboxMeta {
  purposes: PurposeMeta[]; statuses: { key: string; nameEn: string; nameAr: string }[]; priorities: Priority[]; defaultResponseWorkingDays: number;
  maxRecipients: number; allowForward: boolean; completedTabDays: number; prefilledDueDate: string | null; reviewKinds: string[];
}

export interface SendRoutingRequest {
  subjectKind: SubjectKind; subjectId: string; purpose: RoutingPurpose; recipientIds: string[]; instructions: string | null; priority: Priority | null;
  dueDate: string | null; requiresAck: boolean | null; addAsMembers: boolean; resendOf?: string | null;
}
export type ForwardRoutingRequest = Omit<SendRoutingRequest, 'subjectKind' | 'subjectId' | 'resendOf'>;
export interface RoutingPreview {
  ok: UserReference[]; willBeAdded: UserReference[]; refused: { userId: string; reason: string }[]; warnings: string[]; prefilledDueDate: string | null;
}
export interface SendRoutingResponse {
  sendId: string; routings: { id: string; reference: string; recipient: UserReference }[]; addedToWorkItem: UserReference[]; warnings: string[];
}

export interface ActiveDelegation { routingId: string; routingReference: string; delegate: UserReference | null; delegatedBy: UserReference | null; dueDate: string | null; }
export interface RoutingOptions { purposes: RoutingPurpose[]; activeDelegation: ActiveDelegation | null; canRoute: boolean; }

export interface InboxSettings {
  defaultResponseWorkingDays: number; maxRecipients: number; allowForward: boolean; completedTabDays: number;
  updatedAt: string | null; updatedBy: UserReference | null;
}

/** What the send form is about: a record, or a routing being forwarded / sent again. */
export interface SendTarget {
  kind: SubjectKind; id: string; reference: string; title: string | null;
  /** Purposes the caller may use here (GET /routings/options, or the forwardable ones). */
  purposes: RoutingPurpose[];
  /** Forward this routing (child routing). */
  forwardOf?: { id: string; reference: string };
  /** Send a returned / cancelled routing again. */
  resendOf?: { id: string; purpose: RoutingPurpose; recipient: UserReference | null; instructions: string | null };
  /** Fixed purpose (e.g. transfer from the record header). */
  fixedPurpose?: RoutingPurpose;
}

export interface RoutingChainDto { parent: RoutingLink | null; children: RoutingLink[]; }
