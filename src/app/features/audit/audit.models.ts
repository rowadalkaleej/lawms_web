import { RoleSummary } from '../../core/auth/auth.models';
import { UserReference } from '../admin/admin.models';

/** Which log a screen reads: the whole log (audit.read), my own rows (audit.view_own), or the people I supervise. */
export type AuditScope = 'all' | 'own' | 'supervised';

export interface AuditFilter {
  /** yyyy-MM-dd, local days, both included. */
  from: string;
  to: string;
  userId?: string;
  employeeId?: string;
  module?: string;
  action?: string;
  outcome?: '' | 'Success' | 'Failure';
  entityName?: string;
  entityId?: string;
  search?: string;
}

export interface AuditActor {
  id: string; nameEn: string | null; nameAr: string | null; email: string | null; gender?: string | null; photoVersion?: string | null;
}
export interface AuditLogItem {
  id: string; timestamp: string; user: AuditActor | null; module: string | null; action: string; actionLabelEn: string; actionLabelAr: string;
  outcome: 'Success' | 'Failure'; entityName: string; entityId: string | null; description: string | null; ipAddress: string | null;
}
export interface AuditChange { field: string; old: unknown; new: unknown; }
export interface AuditLogDetail extends AuditLogItem {
  userAgent: string | null; requestPath: string | null; requestMethod: string | null; durationMs: number | null;
  changes: AuditChange[]; failureReason: string | null;
}

export interface AuditRecipients { roles: RoleSummary[]; users: UserReference[]; actorSupervisors: boolean; }
export interface AuditEventSetting {
  action: string; module: string; labelEn: string; labelAr: string; isSecurity: boolean; isCritical: boolean; isEnabled: boolean;
  recipients: AuditRecipients; recipientsAreDefault: boolean;
}
export interface AuditRetention { module: string; labelEn: string; labelAr: string; retentionDays: number | null; minimumDays: number; }
export interface AuditSupervision { supervisor: UserReference; employees: UserReference[]; }
export interface AuditSettings { events: AuditEventSetting[]; retention: AuditRetention[]; supervisions: AuditSupervision[]; }
export interface SetRecipientsRequest { roleIds: string[]; userIds: string[]; actorSupervisors: boolean; }

export const AUDIT_MODULES = ['Identity', 'JobTitles', 'Availability', 'Configuration', 'Audit'] as const;
export const MAX_RANGE_DAYS = 92;
export const MAX_EXPORT_ROWS = 50_000;
