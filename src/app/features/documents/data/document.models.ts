import { UserReference } from '../../admin/admin.models';
import { CategoryRef, Confidentiality, PersonOption } from '../../work-items/data/work-item.models';

export type { ActivityItem, CategoryRef, Confidentiality, PagedResult, PersonOption } from '../../work-items/data/work-item.models';

// Feature 11 documents: the shapes of lawms_api Application/DTOs/Documents. `version` is the row version sent back on every
// write; a version of the file is always called `number`.

export type DocumentLinkKind = 'work_item' | 'task' | 'report' | 'correspondence';
export type DocumentAudience = 'record' | 'named';
export type DocumentTab = 'all' | 'mine';
export type DocumentSort = 'updated' | 'title' | 'reference';
/** Linked to one kind of record, or to nothing. */
export type DocumentLinkedTo = 'none' | DocumentLinkKind;

export const DOCUMENT_LINK_KINDS: readonly DocumentLinkKind[] = ['work_item', 'task', 'report', 'correspondence'];
export const DOCUMENT_LINKED_TO: readonly DocumentLinkedTo[] = ['none', ...DOCUMENT_LINK_KINDS];
export const DOCUMENT_TABS: readonly DocumentTab[] = ['all', 'mine'];
export const DOCUMENT_SORTS: readonly DocumentSort[] = ['updated', 'title', 'reference'];

/** Limits fixed in the API (Domain DocumentLimits); file size and types come with `meta`. */
export const DOCUMENT_LIMITS = { titleMin: 3, titleMax: 200, descriptionMax: 2000, noteMax: 500, reasonMin: 2, reasonMax: 1000, maxPeople: 50 } as const;

/** Keys of `allowedActions` (Domain DocumentActions). The UI shows a button only when the server allows it. */
export type DocumentAction =
  | 'edit' | 'add_version' | 'change_people' | 'change_level' | 'link' | 'send' | 'place_hold' | 'release_hold' | 'archive' | 'unarchive' | 'delete';

export interface DocumentUploadLimits { uploadsEnabled: boolean; allowedExtensions: string[]; maxFileBytes: number; maxVersions: number; maxPeople: number; }
export interface DocumentMeta { categories: CategoryRef[]; limits: DocumentUploadLimits; canCreate: boolean; canManage: boolean; canHold: boolean; }
export interface DocumentCounts { all: number; mine: number; }

export interface DocumentQuery {
  tab: DocumentTab; categoryId?: string; linkedTo?: DocumentLinkedTo; workItemId?: string; onHold?: boolean; approved?: boolean; from?: string; to?: string;
  archived?: boolean; q?: string; sort?: DocumentSort; page: number; pageSize: number;
}

/** The linked record, or only `hidden` for someone who can't open it (LK8). */
export interface DocumentLink { kind?: DocumentLinkKind; id?: string; reference?: string; title?: string; hidden?: boolean; }

export interface DocumentListItem {
  id: string; reference: string; title: string; category: CategoryRef | null; confidentiality: Confidentiality; link: DocumentLink | null;
  /** Null when every version was withdrawn. */
  currentNumber: number | null;
  /** The newest approved version, which can be older than the current one. */
  approvedNumber: number | null;
  kind: string | null; updatedAtUtc: string; updatedBy: UserReference | null; onHold: boolean; archived: boolean;
}

/** The section on a record: at most 100 rows, and how many the person can open. */
export interface RecordDocuments { items: DocumentListItem[]; total: number; }

/** Who did something, when, and why. */
export interface DocumentEvent { by: UserReference | null; atUtc: string; reason: string | null; }

/** Name, kind, size and note are null on a withdrawn version for people who can't open it any more. */
export interface DocumentVersion {
  number: number; name: string | null; kind: string | null; sizeBytes: number | null; note: string | null; uploadedBy: UserReference | null;
  uploadedAtUtc: string; approved: { by: UserReference | null; atUtc: string; byDefault: boolean } | null; withdrawn: DocumentEvent | null;
  /** `pending` while it waits for the virus scan; `infected` when it was found infected later and deleted. */
  scanStatus: string;
  canPreview: boolean; canDownload: boolean; canApprove: boolean; canUnapprove: boolean; canWithdraw: boolean;
}

export interface DocumentDetail {
  id: string; reference: string; title: string; category: CategoryRef | null; description: string | null;
  /** The stricter of the document's own level and its record's. */
  confidentiality: Confidentiality;
  ownConfidentiality: Confidentiality; audience: DocumentAudience; people: UserReference[]; link: DocumentLink | null;
  currentNumber: number | null; approvedNumber: number | null; lastNumber: number; versions: DocumentVersion[]; legalHold: DocumentEvent | null;
  createdBy: UserReference | null; createdAtUtc: string; updatedAtUtc: string; archived: DocumentEvent | null; recordArchived: boolean;
  allowedActions: DocumentAction[]; version: number;
}

/** Someone who can be named; one who can't is marked, without the reason (03-design §4). */
export interface DocumentPersonOption extends PersonOption { canBeNamed: boolean; onRecord: boolean; }
/** `recordPeople`: how many active people are on the record; null when no record was given. */
export interface DocumentPeopleOptions { people: DocumentPersonOption[]; recordPeople: number | null; }

/** Who a restricted document is for; nothing is filled in by the server. */
export interface DocumentAudienceRequest { audience: DocumentAudience | null; people: string[]; onlyMe: boolean; }
export interface CreateDocumentRequest extends DocumentAudienceRequest {
  title: string; categoryId: string; description: string | null; linkKind: DocumentLinkKind | null; linkId: string | null; note: string | null;
  confidentiality: Confidentiality;
}
export interface CreateDocumentFromAttachmentRequest extends CreateDocumentRequest { attachmentKind: DocumentLinkKind; attachmentId: string; }
export interface CreateDocumentResponse { id: string; reference: string; version: number; }
export interface UpdateDocumentRequest { title: string; categoryId: string; description: string | null; version: number; }
export interface LinkDocumentRequest extends Partial<DocumentAudienceRequest> { linkKind: DocumentLinkKind; linkId: string; version: number; }
export interface SetDocumentPeopleRequest { audience: DocumentAudience; people: string[]; reason: string | null; version: number; }
export interface ChangeDocumentLevelRequest extends Partial<DocumentAudienceRequest> { confidentiality: Confidentiality; reason: string | null; version: number; }
export interface DocumentSavedResponse { version: number; }
export interface AddDocumentVersionResponse { number: number; version: number; }
export interface DocumentDeletePreview { versions: number; sizeBytes: number; deleteAvailableFrom: string; legalHold: DocumentEvent | null; }
export interface DeleteDocumentRequest { confirmReference: string; password: string; reason: string; }

/** A record picked to link to. */
export interface DocumentRecordPick { kind: DocumentLinkKind; id: string; reference: string; title: string | null; level: Confidentiality; }
