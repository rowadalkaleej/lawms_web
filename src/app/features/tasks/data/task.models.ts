import { UserReference } from '../../admin/admin.models';
import { CategoryRef, LabeledOption, PersonOption } from '../../work-items/data/work-item.models';

export type { PagedResult, PersonOption, CategoryRef, LabeledOption } from '../../work-items/data/work-item.models';

export type TaskStatus = 'scheduled' | 'todo' | 'in_progress' | 'in_review' | 'done' | 'on_hold' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskComplexity = 'simple' | 'moderate' | 'complex';
export type TaskScope = 'mine' | 'created' | 'review' | 'my_items' | 'participating' | 'overdue' | 'unassigned' | 'scheduled' | 'all';
export type TaskSort = 'due' | '-due' | 'priority' | '-updated' | 'reference';
export type TaskAction =
  | 'edit' | 'start' | 'complete' | 'submit_review' | 'withdraw_review' | 'approve' | 'request_changes' | 'hold' | 'resume' | 'reopen'
  | 'cancel' | 'reassign' | 'change_reviewer' | 'change_deadline' | 'checklist_tick' | 'checklist_edit' | 'checklist_add' | 'participants'
  | 'add_subtask' | 'post_update' | 'comment' | 'effort' | 'series' | 'stop_series' | 'release' | 'attach' | 'archive' | 'unarchive' | 'delete' | 'add_document';

export const SCOPES: readonly TaskScope[] = ['mine', 'created', 'review', 'my_items', 'participating', 'overdue', 'unassigned', 'scheduled', 'all'];
/** Scopes that need a permission the caller may lack (the counts answer null for them). */
export const STATUSES: readonly TaskStatus[] = ['scheduled', 'todo', 'in_progress', 'in_review', 'on_hold', 'done', 'cancelled'];
export const PRIORITIES: readonly TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
export const COMPLEXITIES: readonly TaskComplexity[] = ['simple', 'moderate', 'complex'];
export const BOARD_COLUMNS: readonly TaskStatus[] = ['todo', 'in_progress', 'in_review', 'on_hold', 'done'];

export interface WorkItemRef { id: string; reference: string; title: string | null; confidentiality: string; status: string; }
export interface TaskRef { id: string; reference: string; title: string; status: TaskStatus; }
export interface ChecklistProgress { done: number; total: number; }
export interface ChecklistItem { id: string; position: number; text: string; done: boolean; doneBy: UserReference | null; doneAt: string | null; }
export interface SeriesInfo {
  id: string; frequency: 'weekly' | 'monthly'; dayValue: number; nextDueDate: string; endsOn: string | null; active: boolean; stoppedReason: string | null;
}

export interface TaskListItem {
  id: string; reference: string; title: string; status: TaskStatus; priority: TaskPriority; complexity: TaskComplexity; type: CategoryRef;
  workItem: WorkItemRef | null; confidentiality: string; assignee: UserReference | null; reviewer: UserReference | null; requiresReview: boolean;
  startDate: string; dueDate: string | null; overdue: boolean; completedAt: string | null; isSubtask: boolean; openSubtasks: number;
  checklist: ChecklistProgress; recurring: boolean; releaseAt: string | null; isArchived: boolean; version: number;
}

export interface TaskArchiveInfo {
  archivedAt: string; archivedBy: UserReference | null; reason: string | null; deleteAvailableFrom: string;
  /** Feature 11: documents that go with the task when it is deleted. */
  documents?: number;
}

/** Feature 09: the report recommendation a follow-up task came from. */
export interface TaskSourceReport { id: string; reference: string; title: string; recommendationNumber: number | null; }
export interface TaskDetail {
  sourceReport?: TaskSourceReport | null;
  /** Feature 10: the letter a follow-up task came from. */
  sourceCorrespondence?: { id: string; reference: string; subject: string } | null;
  id: string; reference: string; title: string; description: string | null; status: TaskStatus; priority: TaskPriority;
  complexity: TaskComplexity; type: CategoryRef; workItem: WorkItemRef | null; confidentiality: string; parent: TaskRef | null;
  assignee: UserReference | null; assignedBy: UserReference | null; reviewer: UserReference | null; reviewGroup: UserReference[];
  reviewedBy: UserReference | null; requiresReview: boolean; reworkCount: number; participants: UserReference[]; startDate: string;
  dueDate: string | null; originalDueDate: string | null; overdue: boolean; estimatedHours: number | null; actualHours: number | null;
  statusReason: string | null; completedAt: string | null; createdBy: UserReference; createdAt: string; updatedAt: string | null;
  checklist: ChecklistItem[]; subtasks: TaskListItem[]; series: SeriesInfo | null; releaseAt: string | null; releasedAt: string | null;
  attachmentCount: number; commentCount: number; archive: TaskArchiveInfo | null; allowedActions: TaskAction[]; warnings: string[];
  version: number;
}

export interface RecurrenceRequest { frequency: 'weekly' | 'monthly'; dayValue: number; endsOn: string | null; }

export interface CreateTaskRequest {
  title: string; description: string | null; typeId: string; workItemId: string | null; parentId: string | null; assigneeId: string | null;
  requiresReview: boolean; reviewerId: string | null; participantIds: string[] | null; priority: TaskPriority; complexity: TaskComplexity;
  startDate: string | null; dueDate: string | null; estimatedHours: number | null; checklist: string[] | null;
  recurrence: RecurrenceRequest | null; keepHiddenUntilStart: boolean; confirmAddToWorkItem: boolean;
}
export interface CreateTaskResponse { id: string; reference: string; version: number; addedToWorkItem: UserReference[]; warnings: string[]; }
export interface UpdateTaskRequest {
  title: string; description: string | null; typeId: string; priority: TaskPriority; complexity: TaskComplexity; startDate: string; version: number;
}
export interface TaskVersionResponse { version: number; addedToWorkItem: UserReference[]; warnings: string[]; }

export interface TaskReviewers { automatic: PersonOption[]; candidates: PersonOption[]; }

export interface TaskMeta {
  statuses: LabeledOption[]; priorities: LabeledOption[]; complexities: LabeledOption[]; updateKinds: LabeledOption[];
  recurrenceOptions: LabeledOption[]; eventTypes: LabeledOption[]; types: CategoryRef[]; defaultRequiresReview: boolean; boardDoneDays: number;
  today: string; canReadAll: boolean; canAssign: boolean; canCreate: boolean; canArchive: boolean; canDelete: boolean;
  attachmentsEnabled: boolean; maxParticipants: number; maxChecklist: number;
}

export interface TaskCounts {
  mine: number; created: number; review: number; myItems: number; participating: number; overdue: number; unassigned: number | null;
  scheduled: number | null; all: number | null;
}

export interface TaskQuery {
  scope: TaskScope; q?: string; status?: string[]; priority?: string[]; typeId?: string[]; workItemId?: string; assigneeId?: string;
  categoryId?: string[]; overdue?: boolean; unassigned?: boolean; dueWithin?: number; completedFrom?: string; completedTo?: string;
  dueFrom?: string; dueTo?: string; noDueDate?: boolean; sort?: TaskSort; archived?: boolean; page: number; pageSize: number;
}

export interface TaskCard {
  id: string; reference: string; title: string; version: number; status: TaskStatus; priority: TaskPriority; complexity: TaskComplexity;
  workItem: WorkItemRef | null; assignee: UserReference | null; requiresReview: boolean; dueDate: string | null; overdue: boolean;
  checklist: ChecklistProgress; subtasks: number; comments: number; attachments: number; recurring: boolean; isSubtask: boolean;
  allowedMoves: TaskStatus[];
}
export interface BoardColumn { status: TaskStatus; total: number; cards: TaskCard[]; hasMore: boolean; since: string | null; }
export interface TaskBoard { columns: BoardColumn[]; }
export interface BoardQuery { scope: TaskScope; q?: string; priority?: string[]; workItemId?: string; showOnHold?: boolean; }

export interface TaskSettings {
  dueSoonWorkingDays: number; boardDoneDays: number; recurrenceLeadDays: number; defaultRequiresReview: boolean; updatedAt: string | null;
  updatedBy: UserReference | null;
}
export interface WorkItemTaskCounts { open: number; overdue: number; done: number; total: number; }

// ── calendar ──
export type CalendarKind = 'task' | 'work_item' | 'event' | 'report' | 'correspondence';
export type EventType = 'meeting' | 'follow_up' | 'legal_date';
export interface CalendarEntry {
  kind: CalendarKind; id: string; reference: string | null; title: string; date: string; start: string | null; end: string | null;
  priority: string | null; status: string | null; overdue: boolean; confidentiality: string; link: string | null; type: EventType | null;
  verification: 'not_verified' | 'verified' | null; recurring: boolean; cancelled: boolean; workItemReference: string | null; scheduled: boolean;
}
export interface NonWorkingEntry { date: string; weekend: boolean; labelEn: string | null; labelAr: string | null; }
export interface CalendarRange { from: string; to: string; entries: CalendarEntry[]; nonWorking: NonWorkingEntry[]; }
export interface CalendarEventDetail {
  id: string; type: EventType; title: string; date: string; start: string | null; end: string | null; workItem: WorkItemRef | null;
  invitees: UserReference[]; locationNote: string | null; sourceNote: string | null; verifier: UserReference | null;
  verification: 'not_verified' | 'verified' | null; verifiedAt: string | null; verificationNote: string | null; frequency: string | null;
  dayValue: number | null; repeatUntil: string | null; status: 'scheduled' | 'cancelled'; cancelReason: string | null; createdBy: UserReference;
  createdAt: string; allowedActions: ('edit' | 'cancel' | 'verify')[]; version: number;
}
export interface EventRequest {
  type?: EventType; title: string; date: string; start: string | null; end: string | null; workItemId?: string | null; inviteeIds: string[] | null;
  locationNote: string | null; sourceNote: string | null; verifierId: string | null; recurrence: RecurrenceRequest | null; version?: number;
  confirmAddToWorkItem: boolean;
}
