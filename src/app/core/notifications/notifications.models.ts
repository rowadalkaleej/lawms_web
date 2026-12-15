import { RoleSummary } from '../auth/auth.models';
import { UserReference } from '../../features/admin/admin.models';

/** Feature 04 (05-api §1–§6, 09 §8). Field names follow the API's camelCase JSON. */
export interface NotificationItem {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string | null;
  link: string | null;
  isHighPriority: boolean;
  isRead: boolean;
  createdAtUtc: string;
  readAtUtc: string | null;
  actor: UserReference | null;
}

export interface UnreadCount { count: number; actionCount: number; }

export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface PendingAction {
  id: string;
  kind: string;
  reference: string;
  title: string;
  link: string;
  priority: Priority;
  dueDate: string | null;
  openedAtUtc: string;
  waitingMinutes: number;
  escalated: boolean;
  assignedBy: UserReference | null;
}

export interface AdminPendingAction {
  id: string;
  kind: string;
  reference: string;
  titleEn: string;
  titleAr: string;
  link: string;
  priority: Priority;
  dueDate: string | null;
  openedAtUtc: string;
  waitingMinutes: number;
  reminderCount: number;
  escalationLevel: number;
  assignee: UserReference;
}

/** Why a channel is on or off for this person (PreferenceResolver reason codes). */
export type ChannelReason = 'mandatory' | 'locked' | 'email_paused' | 'mine' | 'organisation_default' | 'catalog_default' | 'not_supported' | string;

export interface ChannelState { enabled: boolean; reason: ChannelReason; editable: boolean; defaultEnabled: boolean; }

export interface PreferenceType {
  type: string;
  labelEn: string;
  labelAr: string;
  descriptionEn: string;
  descriptionAr: string;
  inApp: ChannelState | null;
  email: ChannelState | null;
}

export interface PreferenceCategory { key: string; labelEn: string; labelAr: string; types: PreferenceType[]; }

export interface PreferencesView { emailPaused: boolean; hasEmail: boolean; categories: PreferenceCategory[]; }

export type Channel = 'in_app' | 'email';

export interface PreferenceChange { type: string; channel: Channel; enabled: boolean; }

export interface AdminChannel { enabled: boolean; locked: boolean; mandatory: boolean; catalogDefault: boolean; }

export interface TypeSettings {
  type: string;
  category: string;
  categoryLabelEn: string;
  categoryLabelAr: string;
  labelEn: string;
  labelAr: string;
  descriptionEn: string;
  descriptionAr: string;
  inApp: AdminChannel | null;
  email: AdminChannel | null;
  usersOverriding: { inApp: number; email: number };
}

export interface TypeSettingsRequest {
  inApp: { enabled: boolean; locked: boolean } | null;
  email: { enabled: boolean; locked: boolean } | null;
}

export type Timing = 'working_time' | 'any_time';

export interface ActionPolicy {
  priority: Priority;
  enabled: boolean;
  timing: Timing;
  firstAfterMinutes: number;
  repeatEveryMinutes: number;
  escalateAfterMinutes: number | null;
  escalationRoles: RoleSummary[];
  secondEscalationRoles: RoleSummary[];
  notifyAssigner: boolean;
  isDefault: boolean;
}

export interface ActionPolicyRequest {
  enabled: boolean;
  timing: Timing;
  firstAfterMinutes: number;
  repeatEveryMinutes: number;
  escalateAfterMinutes: number | null;
  escalationRoleIds: string[];
  secondEscalationRoleIds: string[];
  notifyAssigner: boolean;
}

/** day: 0 = Sunday … 6 = Saturday (System.DayOfWeek). start / end: "HH:mm". */
export interface WorkingDay { day: number; on: boolean; start: string; end: string; }

export interface NonWorkingDay { date: string; labelEn: string; labelAr: string; }

export interface WorkingTime {
  timeZone: string;
  week: WorkingDay[];
  nonWorkingDays: NonWorkingDay[];
  isOpenNow: boolean;
  nextOpenAtUtc: string | null;
  isDefault: boolean;
}

export interface EmailDelivery {
  id: string;
  type: string;
  typeLabelEn: string;
  typeLabelAr: string;
  recipient: UserReference | null;
  toAddress: string;
  subject: string;
  status: 'queued' | 'sending' | 'retrying' | 'sent' | 'failed' | string;
  attempts: number;
  createdAtUtc: string;
  sentAtUtc: string | null;
  nextAttemptAtUtc: string | null;
  lastError: string | null;
}

export interface EmailDeliverySummary { queued: number; retrying: number; failedLast7Days: number; sentLast24Hours: number; }

export interface EmailDeliveryFilter { status?: string; type?: string; recipientId?: string; from?: string; to?: string; }

export interface CatalogCategory { key: string; labelEn: string; labelAr: string; order: number; }
export interface CatalogType {
  type: string; category: string; labelEn: string; labelAr: string; descriptionEn: string; descriptionAr: string; channels: string[]; isHighPriority: boolean;
}
export interface NotificationCatalog { categories: CatalogCategory[]; types: CatalogType[]; }

/** Hub messages (Infrastructure/Notifications/NotificationsHub.cs). */
export interface CreatedMessage { notification: NotificationItem; unreadCount: number; }
export interface ReadMessage { ids: string[] | null; unreadCount: number; }
export interface ActionsMessage { openCount: number; }

export const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];
