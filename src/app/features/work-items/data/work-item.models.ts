import { UserReference } from '../../admin/admin.models';

// Feature 05 work items: the shapes of lawms_api Application/DTOs/WorkItems (05-api §3).

export type WorkItemStatus = 'open' | 'in_progress' | 'in_review' | 'on_hold' | 'closed' | 'cancelled';
export type WorkItemPriority = 'low' | 'medium' | 'high' | 'urgent';
export type Confidentiality = 'internal' | 'restricted';
export type WorkItemRole = 'owner' | 'member' | 'viewer' | 'creator';
export type WorkItemTab = 'active' | 'mine' | 'in_review' | 'on_hold' | 'closed' | 'all' | 'archived';
export type WorkItemSort = 'due' | '-due' | 'priority' | '-updated' | 'reference';
export type UpdateKind = 'update' | 'obstacle' | 'delay';

export const TABS: readonly WorkItemTab[] = ['active', 'mine', 'in_review', 'on_hold', 'closed', 'all', 'archived'];
export const STATUSES: readonly WorkItemStatus[] = ['open', 'in_progress', 'in_review', 'on_hold', 'closed', 'cancelled'];
export const PRIORITIES: readonly WorkItemPriority[] = ['low', 'medium', 'high', 'urgent'];
export const LEVELS: readonly Confidentiality[] = ['internal', 'restricted'];
export const UPDATE_KINDS: readonly UpdateKind[] = ['update', 'obstacle', 'delay'];

/** Keys of `allowedActions` (Domain WorkItemActions). The UI shows a button only when the server allows it. */
export type WorkItemAction =
  | 'edit' | 'start' | 'hold' | 'resume' | 'close' | 'reopen' | 'cancel'
  | 'withdraw_closure' | 'approve_closure' | 'reject_closure'
  | 'transfer' | 'manage_people' | 'change_confidentiality' | 'post_update' | 'comment' | 'request_update'
  | 'attach' | 'archive' | 'unarchive' | 'delete' | 'add_report' | 'add_correspondence' | 'add_document';

export interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number; }

export interface LabeledOption { key: string; nameEn: string; nameAr: string; }
export interface CategoryRef { id: string; code: string; nameEn: string; nameAr: string; color: string | null; isActive: boolean; }

export interface WorkItemListItem {
  id: string; reference: string; title: string; category: CategoryRef; owner: UserReference;
  priority: WorkItemPriority; confidentiality: Confidentiality; status: WorkItemStatus;
  startDate: string; dueDate: string; isOverdue: boolean; progress: { done: number; total: number } | null;
  updatedAt: string; isArchived: boolean;
}

export interface WorkItemPerson { user: UserReference; role: WorkItemRole; isAvailable: boolean; addedAt: string; }

export interface ClosureRequest {
  id: string; status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; requestedBy: UserReference; approver: UserReference;
  outcome: string; exceptionReason: string | null; requestedAt: string; decisionNote: string | null;
}

export interface UpdateRequest { id: string; requestedBy: UserReference; message: string | null; requestedAt: string; }

export interface ArchiveInfo {
  archivedAt: string; archivedBy: UserReference | null; reason: string | null; deleteAvailableFrom: string;
  /** Feature 11: documents that go with the record when it is deleted. */
  documents?: number;
}

export interface WorkItemDetail {
  id: string; reference: string; version: number; title: string; description: string | null; category: CategoryRef;
  priority: WorkItemPriority; confidentiality: Confidentiality; status: WorkItemStatus;
  startDate: string; dueDate: string; isOverdue: boolean;
  owner: UserReference; createdBy: UserReference; createdAt: string; updatedAt: string | null;
  people: WorkItemPerson[];
  statusReason: string | null; outcome: string | null; exceptionReason: string | null; closedAt: string | null; closedBy: UserReference | null;
  closureRequest: ClosureRequest | null; openUpdateRequests: UpdateRequest[];
  archive: ArchiveInfo | null; myRole: WorkItemRole | null;
  allowedActions: WorkItemAction[]; warnings: string[];
  /** Feature 06: the item's task counts (absent without tasks.read). */
  taskCounts?: { open: number; overdue: number; done: number; total: number } | null;
}

export interface WorkItemMeta {
  statuses: LabeledOption[]; priorities: LabeledOption[]; confidentialityLevels: LabeledOption[]; updateKinds: LabeledOption[];
  closureApproval: 'none' | 'one_stage'; defaultDueDays: number; today: string; attachmentsEnabled: boolean; maxPeople: number;
}

export interface WorkItemCounts { active: number; mine: number; inReview: number; onHold: number; closed: number; all: number; archived: number; }

export interface WorkItemQuery {
  tab: WorkItemTab; q?: string; categoryId?: string[]; status?: string[]; priority?: string[]; confidentiality?: string[];
  ownerId?: string; dueFrom?: string; dueTo?: string; closedFrom?: string; closedTo?: string; overdue?: boolean; sort?: WorkItemSort;
  page: number; pageSize: number;
}

export interface CreateWorkItemRequest {
  title: string; description: string | null; categoryId: string; ownerId: string; memberIds: string[]; viewerIds: string[];
  priority: WorkItemPriority; confidentiality: Confidentiality; startDate: string | null; dueDate: string | null; onlyMe: boolean;
}
export interface CreateWorkItemResponse { id: string; reference: string; warnings: string[]; }

export interface UpdateWorkItemRequest {
  title: string; description: string | null; categoryId: string; priority: WorkItemPriority; startDate: string; dueDate: string; version: number;
}
export interface VersionResponse { version: number; warnings: string[]; }
export interface CloseWorkItemRequest { outcome: string; exceptionReason: string | null; approverId: string | null; version: number; }
export interface CloseWorkItemResponse { status: 'closed' | 'in_review'; version: number; }
export interface SetPeopleRequest { members: string[]; viewers: string[]; removalReason: string | null; removeCreator: boolean; version: number; }

export interface ActivityItem {
  id: string; kind: string; actor: UserReference | null; occurredAt: string;
  data: { fields?: { name: string; old: unknown; new: unknown }[]; reason?: string | null; [key: string]: unknown } | null;
}
export interface UpdateItem { id: string; kind: UpdateKind; body: string; author: UserReference | null; createdAt: string; }
export interface CommentItem {
  id: string; author: UserReference | null; body: string | null; mentions: UserReference[]; createdAt: string; editedAt: string | null;
  isDeleted: boolean; canEdit: boolean; canDelete: boolean;
}
export interface PersonOption { user: UserReference; jobTitleEn: string | null; jobTitleAr: string | null; isAvailable: boolean; }

export interface MyClosureRequest {
  id: string; workItemId: string; reference: string; title: string | null; confidentiality: Confidentiality;
  requestedBy: UserReference; requestedAt: string; outcome: string;
}

export interface WorkItemSettings {
  closureApproval: 'none' | 'one_stage'; defaultDueDays: number;
  attachmentsEnabled: boolean; attachmentMaxFileMb: number; attachmentMaxFilesPerUpload: number; attachmentItemQuotaMb: number;
  attachmentDisabledKinds: string[]; attachmentKeepRemovedDays: number; deleteAfterArchiveDays: number;
  updatedAt: string | null; updatedBy: UserReference | null;
}

// ── attachments (09 §8) ──
export interface AttachmentItem {
  id: string; name: string; kind: string; sizeBytes: number; sha256: string; description: string | null; scanStatus: string;
  uploadedBy: UserReference | null; uploadedAt: string; canDownload: boolean; canPreview: boolean; canRename: boolean; canRemove: boolean;
  canRestore: boolean; removedAt: string | null; removedBy: UserReference | null; removalReason: string | null;
}
export interface AttachmentLimits {
  enabled: boolean; allowedExtensions: string[]; maxFileBytes: number; maxFilesPerUpload: number; maxActiveFiles: number;
  quotaBytes: number; usedBytes: number; activeFiles: number;
}
export interface AttachmentList { items: AttachmentItem[]; limits: AttachmentLimits; canAttach: boolean; }
export interface UploadRejection { fileName: string; code: string; message: string; }
export interface UploadResult { accepted: AttachmentItem[]; rejected: UploadRejection[]; }

// ── archive and delete (11) ──
export interface DeleteWorkItemRequest { reason: string; confirmReference: string; password: string; kpiHistory?: 'keep' | 'remove'; }
export interface DeletedRecordItem {
  id: string; recordKind: string; reference: string; title: string | null; confidentiality: Confidentiality; deletedAt: string;
  deletedBy: UserReference | null; deleteReason: string; filesPurged: boolean;
}
export interface DeletedRecordDetail {
  id: string; recordKind: string; recordId: string; reference: string; title: string | null; confidentiality: Confidentiality;
  categoryCode: string | null; createdAt: string; createdBy: UserReference | null; archivedAt: string; archivedBy: UserReference | null;
  archiveReason: string; deletedAt: string; deletedBy: UserReference | null; deleteReason: string; filesPurgedAt: string | null;
  summary: { people: number; comments: number; updates: number; attachments: number; bytes: number; files: { sha256: string; size: number }[]; /** The record a document was deleted with. */ deletedWith?: string | null };
}
