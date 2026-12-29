import { UserReference } from '../../admin/admin.models';
import { TaskRef, WorkItemRef } from '../../tasks/data/task.models';
import { CategoryRef, LabeledOption, PersonOption } from '../../work-items/data/work-item.models';

export type { PagedResult } from '../../work-items/data/work-item.models';
export type { CategoryRef, LabeledOption, PersonOption, UserReference };

/** Feature 09 reports (05-api, 09 §5). Versions are row versions (xmin) sent back on every write. */
export type ReportStatus = 'draft' | 'in_approval' | 'approved' | 'issued' | 'cancelled';
export const REPORT_STATUSES: readonly ReportStatus[] = ['draft', 'in_approval', 'approved', 'issued', 'cancelled'];
export type ReportTab = 'mine' | 'decide' | 'all' | 'approved';
export const REPORT_TABS: readonly ReportTab[] = ['mine', 'decide', 'all', 'approved'];
export type ReportLevel = 'internal' | 'restricted';
export const REPORT_LEVELS: readonly ReportLevel[] = ['internal', 'restricted'];

export type ReportAction =
  | 'edit' | 'manage_people' | 'change_author' | 'change_confidentiality' | 'submit' | 'finalise' | 'recall' | 'decide' | 'change_approver'
  | 'revise' | 'discard_revision' | 'issue' | 'cancel' | 'create_follow_up' | 'attach' | 'comment' | 'distribute' | 'print' | 'archive'
  | 'unarchive' | 'delete' | 'add_document';

export interface ReportTemplateSection { key: string; titleEn: string; titleAr: string; kind: 'text' | 'recommendations'; isRequired: boolean; guidance: string | null; defaultText: string | null; }
export interface ReportStep {
  position: number; nameEn: string; nameAr: string; role: LabeledOption | null; user: UserReference | null;
  approver?: UserReference | null; state?: 'approved' | 'current' | 'waiting' | null;
}
export interface ReportTemplateOption {
  id: string; nameEn: string; nameAr: string; description: string | null; type: CategoryRef; sections: ReportTemplateSection[];
  steps: ReportStep[]; requiredAttachments: string[];
}
export interface ReportMeta {
  statuses: LabeledOption[]; levels: LabeledOption[]; standardSections: LabeledOption[]; templates: ReportTemplateOption[]; types: CategoryRef[];
  today: string; canCreate: boolean; canManage: boolean; canIssue: boolean; canArchive: boolean; canDelete: boolean; canManageTemplates: boolean;
  maxContributors: number; maxRecommendations: number; maxSections: number; maxSteps: number; maxAttachments: number;
}

export interface ReportQuery {
  tab: ReportTab; status?: ReportStatus[]; typeId?: string; q?: string; includeArchived?: boolean; sort?: string; page: number; pageSize: number;
}
export interface ReportCounts { mine: number; decide: number; all: number; approved: number; }
export interface ReportStepRef { position: number; of: number; nameEn: string; nameAr: string; }
export interface FollowUpProgress { done: number; total: number; }
export interface ReportListItem {
  id: string; reference: string; title: string; type: CategoryRef; status: ReportStatus; versionNumber: number; approvedVersion: number | null;
  effectiveLevel: ReportLevel; author: UserReference | null; workItem: WorkItemRef | null; dueDate: string | null; overdue: boolean;
  currentStep: ReportStepRef | null; waitingFor: UserReference | null; followUps: FollowUpProgress; issuedOn: string | null; isArchived: boolean;
  createdAt: string; updatedAt: string | null;
}

export interface ReportSection {
  key: string; titleEn: string; titleAr: string; kind: 'text' | 'recommendations'; isRequired: boolean; guidance: string | null; body: string | null;
  version: number; updatedBy: UserReference | null; updatedAt: string | null;
}
export interface ReportFollowUp { taskId: string; reference: string; title: string | null; status: string; assignee: UserReference | null; visible: boolean; }
export interface Recommendation { id: string; number: number | null; text: string; firstVersion: number; lastVersion: number | null; followUp: ReportFollowUp | null; }
export interface ReportArchiveInfo { archivedAt: string; archivedBy: UserReference | null; reason: string | null; deleteAvailableFrom: string; }
export interface ReportDetail {
  id: string; reference: string; title: string; addressedTo: string | null; type: CategoryRef; templateId: string | null;
  templateNameEn: string | null; templateNameAr: string | null; templateVersion: number | null; workItem: WorkItemRef | null; task: TaskRef | null;
  level: ReportLevel; effectiveLevel: ReportLevel; itemLevel: ReportLevel | null; status: ReportStatus; versionNumber: number; round: number;
  returnsCount: number; approvedVersion: number | null; showingVersion: number; isRevision: boolean; dueDate: string | null; overdue: boolean;
  issuedOn: string | null; issuedBy: UserReference | null; statusReason: string | null; author: UserReference | null; contributors: UserReference[];
  readers: UserReference[]; steps: ReportStep[]; currentStep: ReportStepRef | null; lastReturnNote: string | null; sections: ReportSection[];
  recommendations: Recommendation[]; earlierRecommendations: Recommendation[]; followUps: FollowUpProgress; requiredAttachments: string[];
  attachmentsCount: number; commentsCount: number; allowedActions: ReportAction[]; archive: ReportArchiveInfo | null; createdAt: string;
  updatedAt: string | null; version: number;
}
export interface ApprovalHistoryItem {
  id: string; versionNumber: number; position: number | null; stepNameEn: string | null; stepNameAr: string | null;
  action: 'submitted' | 'approved' | 'returned' | 'recalled' | 'approver_changed' | 'finalised' | 'approved_by_default'; actor: UserReference | null;
  approver: UserReference | null; note: string | null; occurredAt: string;
}
export interface ReportVersionItem {
  versionNumber: number; status: 'submitted' | 'approved' | 'superseded' | 'discarded'; revisionReason: string | null; rounds: number; returns: number;
  submittedAt: string; submittedBy: UserReference | null; approvedAt: string | null; approvedBy: UserReference | null; issuedOn: string | null;
}
export interface SnapshotSection { key: string; titleEn: string; titleAr: string; kind: string; body: string | null; }
export interface ReportSnapshot {
  title: string; addressedTo: string | null; reportTypeId: string; typeNameEn: string; typeNameAr: string; level: ReportLevel; effectiveLevel: ReportLevel;
  sections: SnapshotSection[]; recommendations: { id: string; number: number; text: string }[];
}
export interface ReportVersionDetail { version: ReportVersionItem; snapshot: ReportSnapshot; }

export interface CreateReportRequest {
  templateId: string; title: string; addressedTo: string | null; workItemId: string | null; taskId: string | null; level: ReportLevel | null;
  dueDate: string | null; contributorIds: string[]; confirmAddToWorkItem: boolean; readerIds: string[]; onlyMe: boolean;
}
export interface CreateReportResponse { id: string; reference: string; version: number; addedToWorkItem: UserReference[]; }
export interface ReportVersionResponse { version: number; addedToWorkItem: UserReference[]; }
export interface SectionSaved { key: string; version: number; updatedAt: string; }
export interface SubmitStepOption {
  position: number; nameEn: string; nameAr: string; role: LabeledOption | null; fixedUser: UserReference | null; fixedUserInvalid: boolean;
  candidates: PersonOption[]; lastApproverId: string | null;
}
export interface SubmitOptions { steps: SubmitStepOption[]; emptyRequiredSections: string[]; requiredAttachments: string[]; attachmentsCount: number; canFinalise: boolean; approvedByDefault?: boolean; }
export interface FollowUpRequest {
  title: string; description: string | null; workItemId: string | null; typeId: string | null; assigneeId: string | null; dueDate: string | null;
  priority: string | null; complexity: string | null; requiresReview: boolean; confirmAddToWorkItem: boolean;
}
export interface ReportDeletePreview { versions: number; attachments: number; comments: number; followUps: number; kpiFacts: number; deleteAvailableFrom: string; documents?: number; }

// ── templates ──
export interface ReportTemplateListItem {
  id: string; nameEn: string; nameAr: string; type: CategoryRef; isActive: boolean; templateVersion: number; sections: number; steps: number;
  reports: number; updatedAt: string | null; version: number;
}
export interface ReportTemplateDetail {
  id: string; nameEn: string; nameAr: string; description: string | null; type: CategoryRef; requiredAttachments: string[]; isActive: boolean;
  templateVersion: number; sections: ReportTemplateSection[]; steps: ReportStep[]; reports: number; version: number;
}
export interface TemplateStepInput { nameEn: string; nameAr: string; roleId: string | null; userId: string | null; }
export interface SaveTemplateRequest {
  nameEn: string; nameAr: string; description: string | null; reportTypeId: string; requiredAttachments: string[];
  sections: ReportTemplateSection[]; steps: TemplateStepInput[]; version: number | null;
}
export interface ReportSettings { decisionDays: number; dueSoonDays: number; maxAttachmentsPerReport: number; updatedBy: UserReference | null; updatedAt: string | null; }
