import { UserReference } from '../../admin/admin.models';
import { Confidentiality, LabeledOption } from '../../work-items/data/work-item.models';

export type { PagedResult, PersonOption } from '../../work-items/data/work-item.models';

// Feature 10 correspondence: the shapes of lawms_api Application/DTOs/Correspondence (05-api).

export type LetterType = 'incoming' | 'outgoing' | 'internal';
export type LetterDirection = 'received' | 'sent';
export type LetterStatus = 'registered' | 'in_progress' | 'responded' | 'closed' | 'draft' | 'in_approval' | 'approved' | 'sent' | 'cancelled';
export type LetterTab = 'mine' | 'reply' | 'all';
export type LetterSort = 'due' | 'reference' | 'updated' | 'date';

export const LETTER_TYPES: readonly LetterType[] = ['incoming', 'outgoing', 'internal'];
export const LETTER_TABS: readonly LetterTab[] = ['mine', 'reply', 'all'];
export const LETTER_STATUSES: readonly LetterStatus[] = [
  'registered', 'in_progress', 'responded', 'closed', 'draft', 'in_approval', 'approved', 'sent', 'cancelled',
];
export const LETTER_SORTS: readonly LetterSort[] = ['due', 'reference', 'updated', 'date'];

/** Keys of `allowedActions` (Domain CorrespondenceActions). The UI shows a button only when the server allows it. */
export type LetterAction =
  | 'edit' | 'change_deadline' | 'start' | 'reply' | 'close' | 'reopen' | 'submit' | 'decide' | 'recall' | 'mark_sent' | 'cancel'
  | 'change_responsible' | 'link' | 'forward' | 'attach' | 'manage_files' | 'create_follow_up' | 'archive' | 'unarchive' | 'add_document';

export interface LetterMeta {
  types: LabeledOption[]; directions: LabeledOption[]; statuses: LabeledOption[]; today: string; defaultReplyDate: string;
  canCreate: boolean; canManage: boolean; maxAttachments: number;
}

export interface LetterCounts { mine: number; reply: number; all: number; }

export interface LetterQuery {
  tab: LetterTab; type?: LetterType; status?: LetterStatus[]; responsibleId?: string; workItemId?: string; from?: string; to?: string;
  overdue?: boolean; archived?: boolean; q?: string; sort?: LetterSort; page: number; pageSize: number;
}

export interface LetterListItem {
  id: string; reference: string; type: LetterType; direction: LetterDirection; status: LetterStatus; subject: string; party: string;
  letterDate: string; responsible: UserReference | null; confidentiality: Confidentiality; replyRequired: boolean; replyDueDate: string | null;
  overdue: boolean; isReply: boolean; workItemReference: string | null; isArchived: boolean;
}

export interface LetterRef { id: string; reference: string; subject: string; type: LetterType; direction: LetterDirection; status: LetterStatus; }
export interface LetterReplyInfo { required: boolean; dueDate: string | null; overdue: boolean; answeredAtUtc: string | null; }
export interface LetterApprovalInfo {
  required: boolean; approver: UserReference | null; waitingSinceUtc: string | null; approvedAtUtc: string | null; lastNote: string | null;
  /** The department manager's own letter: approved without asking anyone. */
  byDefault?: boolean;
}
export interface LetterFollowUp { id: string; reference: string; title: string; status: string; assignee: UserReference | null; dueDate: string | null; }
export interface LetterWorkItem { id: string; reference: string; title: string | null; confidentiality: Confidentiality; status: string; }
export interface LetterTask { id: string; reference: string; title: string; status: string; }

export interface LetterDetail {
  id: string; reference: string; type: LetterType; direction: LetterDirection; status: LetterStatus; subject: string; party: string;
  partyReference: string | null; letterDate: string; summary: string | null; confidentiality: Confidentiality; responsible: UserReference | null;
  createdBy: UserReference | null; createdAtUtc: string; updatedAtUtc: string | null; workItem: LetterWorkItem | null; task: LetterTask | null;
  replyTo: LetterRef | null; replies: LetterRef[]; reply: LetterReplyInfo; approval: LetterApprovalInfo; sentOn: string | null;
  statusReason: string | null; followUps: LetterFollowUp[]; attachmentsCount: number;
  archived: { atUtc: string; by: UserReference | null; reason: string | null } | null; allowedActions: LetterAction[]; version: number;
}

export interface RegisterLetterRequest {
  type: LetterType; direction: LetterDirection; subject: string; party: string; partyReference: string | null; letterDate: string;
  summary: string | null; responsibleId: string | null; workItemId: string | null; taskId: string | null; replyToId: string | null;
  replyRequired: boolean; replyDueDate: string | null;
}
export interface RegisterLetterResponse { id: string; reference: string; version: number; }
export interface UpdateLetterRequest {
  subject: string; party: string; partyReference: string | null; letterDate: string; summary: string | null; version: number;
}
export interface LetterVersionResponse { version: number; addedToWorkItem: UserReference[]; }
export interface LetterFollowUpRequest {
  title: string; description: string | null; workItemId: string | null; typeId: string | null; assigneeId: string | null;
  dueDate: string | null; priority: string; complexity: string | null; requiresReview: boolean; confirmAddToWorkItem: boolean;
}
