/**
 * E2E-only test data. Inserts its own roles and users straight into a throwaway test database
 * (the app itself never seeds data). Needs `psql` and LAWMS_E2E_DB, e.g.
 * postgresql://lawms:secret@localhost:5432/lawms_e2e
 */
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { ALL_PERMISSIONS } from '../src/app/core/auth/permissions';

export const PASSWORD = 'Rowad#Legal2026';
export const USERS = {
  admin: { email: 'admin@e2e.test', en: ['Test', 'Admin'], ar: ['اختبار', 'المشرف'], gender: 1 },
  /** Second administrator: the API allows 5 sign-ins per account per minute, so admin-heavy tests share the load. */
  manager: { email: 'manager@e2e.test', en: ['Test', 'Manager'], ar: ['اختبار', 'المدير'] },
  viewer: { email: 'viewer@e2e.test', en: ['Test', 'Viewer'], ar: ['اختبار', 'المطلع'], phone: '+966500000001', gender: 2 },
  fresh: { email: 'fresh@e2e.test', en: ['Test', 'Fresh'], ar: ['اختبار', 'الجديد'] },
  /** Own accounts for the picture tests, so the per-account sign-in limit of the other tests does not apply. */
  photoF: { email: 'photo.f@e2e.test', en: ['Test', 'Photo'], ar: ['اختبار', 'الصورة'], gender: 2 },
  photoM: { email: 'photo.m@e2e.test', en: ['Test', 'Photo'], ar: ['اختبار', 'الصورة'], gender: 1 },
  /** Feature 03: gets a job title in the tests; marks themself not available; audits the viewer as a supervisor; runs the admin side. */
  titled: { email: 'titled@e2e.test', en: ['Test', 'Titled'], ar: ['اختبار', 'المسمى'], gender: 1 },
  away: { email: 'away@e2e.test', en: ['Test', 'Away'], ar: ['اختبار', 'الغائب'], gender: 2 },
  supervisor: { email: 'supervisor@e2e.test', en: ['Test', 'Supervisor'], ar: ['اختبار', 'المراقب'], gender: 1 },
  configAdmin: { email: 'config@e2e.test', en: ['Test', 'Config'], ar: ['اختبار', 'الإعدادات'], gender: 2 },
  titleAdmin: { email: 'titles@e2e.test', en: ['Test', 'Titles'], ar: ['اختبار', 'المسميات'], gender: 1 },
  /** Audited by the supervisor (its own account: the viewer signs in often in the other tests). */
  supervised: { email: 'supervised@e2e.test', en: ['Test', 'Supervised'], ar: ['اختبار', 'المتابَع'], gender: 2 },
  /** Feature 04: receives notifications and has items waiting for action; changes their own password. */
  notified: { email: 'notified@e2e.test', en: ['Test', 'Notified'], ar: ['اختبار', 'المُبلَّغ'], gender: 1 },
  /** Feature 04: second receiver (roles changed by an admin, phone view). */
  notified2: { email: 'notified2@e2e.test', en: ['Test', 'Receiver'], ar: ['اختبار', 'المستلم'], gender: 2 },
  /** Feature 04: changes the notification settings (defaults, locks, reminders, working time). */
  notifAdmin: { email: 'notif.admin@e2e.test', en: ['Test', 'Notify'], ar: ['اختبار', 'الإشعارات'], gender: 1 },
  /** Feature 01 revision 09: reloads while a refresh answer is lost (grace window). */
  reloader: { email: 'reloader@e2e.test', en: ['Test', 'Reloader'], ar: ['اختبار', 'المُحدِّث'], gender: 1 },
  /** Feature 05: creates and owns work items (read + create only). */
  wiOwner: { email: 'wi.owner@e2e.test', en: ['Test', 'Owner'], ar: ['اختبار', 'المسؤول'], gender: 1 },
  /** Feature 05: added to items as a member. */
  wiMember: { email: 'wi.member@e2e.test', en: ['Test', 'Member'], ar: ['اختبار', 'العضو'], gender: 2 },
  /** Feature 05: approves closing, archives (lead role). */
  wiLead: { email: 'wi.lead@e2e.test', en: ['Test', 'Lead'], ar: ['اختبار', 'القائد'], gender: 1 },
  /** Feature 05: every permission; deletes archived items and changes the work item settings. */
  wiManager: { email: 'wi.manager@e2e.test', en: ['Test', 'Chief'], ar: ['اختبار', 'الرئيس'], gender: 2 },
  /** Feature 05: may read work items but is on none of them. */
  wiOutsider: { email: 'wi.outsider@e2e.test', en: ['Test', 'Outsider'], ar: ['اختبار', 'الخارجي'], gender: 1 },
  /** Feature 05: phone and screenshots. */
  wiPhone: { email: 'wi.phone@e2e.test', en: ['Test', 'Mobile'], ar: ['اختبار', 'الجوال'], gender: 2 },
  /** Feature 06: creates items and tasks (no assign permission: tasks go to themself). */
  tkWorker: { email: 'tk.worker@e2e.test', en: ['Test', 'Worker'], ar: ['اختبار', 'المنفذ'], gender: 1 },
  /** Feature 06: assigns tasks to others and reviews (lead role: tasks.assign, reviews.perform). */
  tkLead: { email: 'tk.lead@e2e.test', en: ['Test', 'Coach'], ar: ['اختبار', 'الموجّه'], gender: 2 },
  /** Feature 06: verifies legal dates and reviews (reviews.perform). */
  tkReviewer: { email: 'tk.reviewer@e2e.test', en: ['Test', 'Checker'], ar: ['اختبار', 'المدقق'], gender: 1 },
  /** Feature 06: can open tasks but is on no work item. */
  tkOutsider: { email: 'tk.outsider@e2e.test', en: ['Test', 'Stranger'], ar: ['اختبار', 'الغريب'], gender: 2 },
  /** Feature 06: screenshots (every permission). */
  tkShots: { email: 'tk.shots@e2e.test', en: ['Test', 'Camera'], ar: ['اختبار', 'المصوّر'], gender: 1 },
  /** Feature 07: sends routings (work items + tasks + inbox, no manage). */
  inboxA: { email: 'inbox.a@e2e.test', en: ['Test', 'Sender'], ar: ['اختبار', 'المُحيل'], gender: 1 },
  /** Feature 07: receives routings. */
  inboxB: { email: 'inbox.b@e2e.test', en: ['Test', 'Recipient'], ar: ['اختبار', 'المُحال'], gender: 2 },
  /** Feature 07: second recipient. */
  inboxC: { email: 'inbox.c@e2e.test', en: ['Test', 'Helper'], ar: ['اختبار', 'المساعد'], gender: 1 },
  /** Feature 07: every permission (adds members to confidential items, settings, screenshots). */
  inboxMgr: { email: 'inbox.mgr@e2e.test', en: ['Test', 'Director'], ar: ['اختبار', 'المدير العام'], gender: 2 },
  /** Feature 07: has inbox access but is on no item. */
  inboxOut: { email: 'inbox.out@e2e.test', en: ['Test', 'Visitor'], ar: ['اختبار', 'الزائر'], gender: 1 },
  /** Feature 08: sees workload and team performance, assigns, evaluates and decides delay excuses. */
  kpiLead: { email: 'kpi.lead@e2e.test', en: ['Test', 'Planner'], ar: ['اختبار', 'المخطط'], gender: 2 },
  /** Feature 08: works on tasks (own performance, timer, delay excuse, self-assessment). */
  kpiWorker: { email: 'kpi.worker@e2e.test', en: ['Test', 'Doer'], ar: ['اختبار', 'المنجز'], gender: 1 },
  /** Feature 08: receives redistributed tasks. */
  kpiHelper: { email: 'kpi.helper@e2e.test', en: ['Test', 'Backup'], ar: ['اختبار', 'البديل'], gender: 2 },
  /** Feature 08: every permission (KPI settings, deletes, screenshots). */
  kpiMgr: { email: 'kpi.mgr@e2e.test', en: ['Test', 'Head'], ar: ['اختبار', 'الرئيس الأعلى'], gender: 1 },
  /** Feature 09: writes reports (author). */
  rpAuthor: { email: 'rp.author@e2e.test', en: ['Test', 'Writer'], ar: ['اختبار', 'الكاتب'], gender: 1 },
  /** Feature 09: first approval step (holds the e2e_rp_lead role). */
  rpLead: { email: 'rp.lead@e2e.test', en: ['Test', 'Approver'], ar: ['اختبار', 'المعتمد'], gender: 2 },
  /** Feature 09: second approval step (named person on the template). */
  rpChief: { email: 'rp.chief@e2e.test', en: ['Test', 'Signer'], ar: ['اختبار', 'الموقّع'], gender: 1 },
  /** Feature 09: may read reports but is on none of them. */
  rpOut: { email: 'rp.out@e2e.test', en: ['Test', 'Passerby'], ar: ['اختبار', 'العابر'], gender: 2 },
  /** Feature 09: every permission (templates, issue, settings, screenshots). */
  rpMgr: { email: 'rp.mgr@e2e.test', en: ['Test', 'Editor'], ar: ['اختبار', 'المحرر'], gender: 2 },
  /** Feature 10: registers letters and writes replies. */
  coReg: { email: 'co.reg@e2e.test', en: ['Test', 'Registrar'], ar: ['اختبار', 'المسجل'], gender: 2 },
  /** Feature 10: responsible for letters. */
  coResp: { email: 'co.resp@e2e.test', en: ['Test', 'Responder'], ar: ['اختبار', 'المجيب'], gender: 1 },
  /** Feature 10: approves outgoing letters. */
  coAppr: { email: 'co.appr@e2e.test', en: ['Test', 'Authorizer'], ar: ['اختبار', 'المفوض'], gender: 1 },
  /** Feature 10: every permission (screenshots, closes work items). */
  coMgr: { email: 'co.mgr@e2e.test', en: ['Test', 'Chair'], ar: ['اختبار', 'رئيس الجلسة'], gender: 2 },
  /** Restricted records (feature 11, 09): the department manager, who opens everything and whose own work is approved by default. */
  rrMgr: { email: 'rr.mgr@e2e.test', en: ['Test', 'Head'], ar: ['اختبار', 'مدير الإدارة'], gender: 1 },
  /** Restricted records: no permission at all; opens only what they are assigned to. */
  rrPlain: { email: 'rr.plain@e2e.test', en: ['Test', 'Guest'], ar: ['اختبار', 'الضيف'], gender: 2 },
  /** Feature 10: may read letters but is on no restricted item. */
  coOut: { email: 'co.out@e2e.test', en: ['Test', 'Stranger'], ar: ['اختبار', 'الغريب'], gender: 2 },
  /** Feature 11: adds documents. */
  dcEmp: { email: 'dc.emp@e2e.test', en: ['Test', 'Employee'], ar: ['اختبار', 'الموظف'], gender: 1 },
  /** Feature 11: supervisor who manages documents but opens only the restricted ones they are assigned to. */
  dcLead: { email: 'dc.lead@e2e.test', en: ['Test', 'Captain'], ar: ['اختبار', 'قائد الفريق'], gender: 2 },
  /** Feature 11: marks versions as approved; adds nothing. */
  dcAppr: { email: 'dc.appr@e2e.test', en: ['Test', 'Endorser'], ar: ['اختبار', 'المصادق'], gender: 1 },
  /** Feature 11: the department manager (every permission, also records.full_access). */
  dcMgr: { email: 'dc.mgr@e2e.test', en: ['Test', 'Principal'], ar: ['اختبار', 'مدير القسم'], gender: 1 },
  /** Feature 11: reads documents but is on no restricted record. */
  dcOut: { email: 'dc.out@e2e.test', en: ['Test', 'Bystander'], ar: ['اختبار', 'غير المعني'], gender: 2 },
  /** Feature 11: no permission at all; opens only the documents they are named on. */
  dcNamed: { email: 'dc.named@e2e.test', en: ['Test', 'Reader'], ar: ['اختبار', 'القارئ'], gender: 1 },
} as const;

/** Feature 09 report types (the app ships defaults; e2e uses its own names). */
export const REPORT_TYPES = [
  { code: 'e2e_memo', en: 'Legal memo', ar: 'مذكرة قانونية', color: '#264089' },
] as const;

/** Feature 05 categories (configuration list values; the app ships none). */
export const CATEGORIES = [
  { code: 'e2e_contract', en: 'Contract review', ar: 'مراجعة عقد', color: '#264089' },
  { code: 'e2e_case', en: 'Court case', ar: 'قضية', color: '#F68C1F' },
  { code: 'e2e_opinion', en: 'Legal opinion', ar: 'رأي قانوني', color: '#1AA152' },
] as const;

/** Feature 06 task types (configuration list values; the app ships none). */
export const TASK_TYPES = [
  { code: 'e2e_review', en: 'Review', ar: 'مراجعة', color: '#264089' },
  { code: 'e2e_drafting', en: 'Drafting', ar: 'صياغة', color: '#1AA152' },
] as const;

/** Feature 11 document categories (configuration list values). */
export const DOCUMENT_CATEGORIES = [
  { code: 'e2e_agreements', en: 'Agreements', ar: 'اتفاقيات', color: '#264089' },
  { code: 'e2e_evidence', en: 'Evidence', ar: 'أدلة', color: '#F68C1F' },
  { code: 'e2e_forms', en: 'Forms', ar: 'نماذج', color: '#1AA152' },
] as const;

function category(c: { code: string; en: string; ar: string; color: string }, order: number, list = 'work_item_categories'): string {
  return `INSERT INTO lawms.lookup_items (id, list_key, code, name_en, name_ar, color, sort_order, is_system, is_active, created_at_utc)
    VALUES ('${randomUUID()}', ${q(list)}, ${q(c.code)}, ${q(c.en)}, ${q(c.ar)}, ${q(c.color)}, ${order}, false, true, now())
    ON CONFLICT (list_key, code) DO UPDATE SET is_active = true;`;
}

/** Items waiting for the notified user's action (no module creates them yet, so the test data does). */
function pendingAction(email: string, ref: string, en: string, ar: string, priority: string, link: string, hoursAgo: number, escalation: number): string {
  return `INSERT INTO lawms.pending_actions (id, kind, subject_id, reference, title_en, title_ar, link, assignee_user_id, priority, opened_at_utc, reminder_count, escalation_level)
    SELECT '${randomUUID()}', 'e2e', ${q(ref)}, ${q(ref)}, ${q(en)}, ${q(ar)}, ${q(link)}, id, ${q(priority)}, now() - interval '${hoursAgo} hours', ${escalation}, ${escalation}
    FROM lawms.users WHERE email = ${q(email)};`;
}

/** ASP.NET Core Identity v3 hash: PBKDF2-HMAC-SHA512, 100,000 iterations, 16-byte salt, 32-byte subkey. */
function identityHash(password: string): string {
  const salt = randomBytes(16);
  const subkey = pbkdf2Sync(password, salt, 100_000, 32, 'sha512');
  const header = Buffer.alloc(13);
  header.writeUInt8(0x01, 0);
  header.writeUInt32BE(2, 1);
  header.writeUInt32BE(100_000, 5);
  header.writeUInt32BE(16, 9);
  return Buffer.concat([header, salt, subkey]).toString('base64');
}

const q = (v: string | null) => (v === null ? 'NULL' : `'${v.replace(/'/g, "''")}'`);

function role(name: string, en: string, ar: string, permissions: readonly string[]): { id: string; sql: string } {
  const id = randomUUID();
  let sql = `INSERT INTO lawms.roles (id, name, normalized_name, name_en, name_ar, is_system, sort_order, is_active, created_at_utc, concurrency_stamp)
    VALUES ('${id}', ${q(name)}, ${q(name.toUpperCase())}, ${q(en)}, ${q(ar)}, false, 0, true, now(), '${randomUUID()}');\n`;
  for (const p of permissions) {
    sql += `INSERT INTO lawms.role_claims (role_id, claim_type, claim_value, "group", display_name) VALUES ('${id}', 'permissions', ${q(p)}, ${q(p.split('.')[0])}, ${q(p)});\n`;
  }
  return { id, sql };
}

function user(u: (typeof USERS)[keyof typeof USERS], roleIds: string[], mustChange: boolean): string {
  const id = randomUUID();
  const phone = 'phone' in u ? u.phone : null;
  const gender = 'gender' in u ? String(u.gender) : 'NULL';
  let sql = `INSERT INTO lawms.users (id, first_name_en, last_name_en, first_name_ar, last_name_ar, preferred_language, must_change_password, is_active,
    created_at_utc, phone_number, gender, user_name, normalized_user_name, email, normalized_email, email_confirmed, password_hash, security_stamp, concurrency_stamp, lockout_enabled)
    VALUES ('${id}', ${q(u.en[0])}, ${q(u.en[1])}, ${q(u.ar[0])}, ${q(u.ar[1])}, 'ar', ${mustChange}, true, now(), ${q(phone)}, ${gender}, ${q(u.email)}, ${q(u.email.toUpperCase())},
    ${q(u.email)}, ${q(u.email.toUpperCase())}, true, ${q(identityHash(PASSWORD))}, '${randomBytes(16).toString('hex').toUpperCase()}', '${randomUUID()}', true);\n`;
  for (const r of roleIds) sql += `INSERT INTO lawms.user_roles (user_id, role_id) VALUES ('${id}', '${r}');\n`;
  return sql;
}

export function seed(): void {
  const db = process.env['LAWMS_E2E_DB'];
  if (!db) throw new Error('Set LAWMS_E2E_DB to a throwaway PostgreSQL database that the API under test uses.');
  const admin = role('e2e_admin', 'E2E administrator', 'مدير الاختبار', ALL_PERMISSIONS.filter((p) => p !== 'records.full_access'));   // the manager's role only
  const viewer = role('e2e_viewer', 'E2E viewer', 'مطلع الاختبار', ['work_items.read', 'tasks.read']);
  /** Given only through a job title in the feature 03 tests. */
  const reports = role('e2e_reports', 'E2E reports', 'تقارير الاختبار', ['reports.read']);
  const wiWorker = role('e2e_wi_worker', 'E2E work items', 'أعمال الاختبار', ['work_items.read', 'work_items.create']);
  const wiLead = role('e2e_wi_lead', 'E2E work item lead', 'قائد أعمال الاختبار',
    ['work_items.read', 'work_items.create', 'work_items.transfer', 'work_items.archive', 'approvals.perform']);
  const tkWorker = role('e2e_tk_worker', 'E2E tasks', 'مهام الاختبار', ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create']);
  const tkLead = role('e2e_tk_lead', 'E2E task lead', 'قائد مهام الاختبار',
    ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create', 'tasks.assign', 'reviews.perform']);
  const tkReviewer = role('e2e_tk_reviewer', 'E2E task reviewer', 'مراجع مهام الاختبار', ['work_items.read', 'tasks.read', 'tasks.create', 'reviews.perform']);
  const inboxWorker = role('e2e_inbox', 'E2E inbox', 'وارد الاختبار',
    ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create', 'tasks.assign', 'inbox.read']);
  const kpiLead = role('e2e_kpi_lead', 'E2E KPI lead', 'قائد مؤشرات الاختبار',
    ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create', 'tasks.assign', 'tasks.evaluate', 'reviews.perform',
      'workload.view', 'performance.view_team', 'dashboard.view']);
  const rpWorker = role('e2e_rp_worker', 'E2E report writer', 'كاتب تقارير الاختبار',
    ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create', 'reports.read', 'reports.create']);
  const rpLead = role('e2e_rp_lead', 'E2E report approver', 'معتمد تقارير الاختبار', ['work_items.read', 'tasks.read', 'reports.read']);
  const coPermissions = ['work_items.read', 'work_items.create', 'tasks.read', 'tasks.create', 'tasks.assign', 'inbox.read', 'correspondence.read', 'correspondence.create'];
  const coWorker = role('e2e_co_worker', 'E2E letters', 'مراسلات الاختبار', coPermissions);
  const coLead = role('e2e_co_lead', 'E2E letter approver', 'معتمد مراسلات الاختبار', [...coPermissions, 'approvals.perform']);
  const manager = role('e2e_rr_manager', 'E2E department manager', 'مدير إدارة الاختبار', ALL_PERMISSIONS);
  const dcWorker = role('e2e_dc_worker', 'E2E documents', 'مستندات الاختبار',
    [...coPermissions, 'reports.read', 'reports.create', 'documents.read', 'documents.create']);
  const dcLead = role('e2e_dc_lead', 'E2E document lead', 'قائد مستندات الاختبار',
    [...coPermissions, 'documents.read', 'documents.create', 'documents.manage', 'approvals.perform']);
  const dcApprover = role('e2e_dc_approver', 'E2E document approver', 'معتمد مستندات الاختبار',
    ['work_items.read', 'inbox.read', 'correspondence.read', 'documents.read', 'approvals.perform']);
  const tkReader = role('e2e_tk_reader', 'E2E task reader', 'قارئ مهام الاختبار', ['work_items.read', 'tasks.read']);
  const sql = [
    'BEGIN;',
    // Feature 03 tables that point at users / roles. Job titles and list values stay (tests use unique names).
    'TRUNCATE lawms.user_availability, lawms.audit_supervisions, lawms.audit_event_recipients, lawms.audit_event_settings, lawms.audit_retention;',
    // Feature 04: notifications, preferences and the organisation's notification settings.
    'TRUNCATE lawms.notifications, lawms.notification_events, lawms.email_deliveries, lawms.pending_actions, lawms.user_notification_preferences, lawms.user_notification_settings,'
      + ' lawms.notification_type_settings, lawms.action_reminder_policies, lawms.working_time_settings, lawms.non_working_days;',
    'UPDATE lawms.job_titles SET is_active = true;',
    // Feature 11: documents, before the records they are on. TRUNCATE passes the row trigger that protects held documents.
    'TRUNCATE lawms.documents, lawms.document_versions, lawms.document_people, lawms.document_activities, lawms.document_counters;',
    // Feature 05: work items and their settings (back to the defaults).
    'TRUNCATE lawms.work_items, lawms.work_item_people, lawms.work_item_activities, lawms.work_item_updates, lawms.work_item_update_requests,'
      + ' lawms.work_item_comments, lawms.work_item_closure_requests, lawms.work_item_attachments, lawms.deleted_records, lawms.work_item_counters CASCADE;',
    // Feature 06: tasks, events and their settings.
    'TRUNCATE lawms.tasks, lawms.task_series, lawms.task_activities, lawms.task_attachments, lawms.task_checklist_items, lawms.task_comments,'
      + ' lawms.task_deadline_notices, lawms.task_participants, lawms.task_reviewers, lawms.task_updates, lawms.task_counters,'
      + ' lawms.calendar_events, lawms.calendar_event_people CASCADE;',
    ...CATEGORIES.map((c, i) => category(c, i)),
    ...TASK_TYPES.map((c, i) => category(c, i, 'task_types')),
    ...REPORT_TYPES.map((c, i) => category(c, i, 'report_types')),
    ...DOCUMENT_CATEGORIES.map((c, i) => category(c, i, 'document_categories')),
    'TRUNCATE lawms.user_permission_overrides, lawms.user_sessions, lawms.refresh_tokens, lawms.user_roles, lawms.role_claims, lawms.user_claims, lawms.user_tokens, lawms.user_logins, lawms.audit_logs, lawms.users, lawms.roles CASCADE;',
    // Feature 07: routings and the inbox settings.
    'TRUNCATE lawms.routings, lawms.routing_sends, lawms.routing_counters CASCADE;',
    // Feature 08: KPI facts, evaluations, excuses, time, capacity and targets.
    // Feature 09: reports, templates and their settings.
    'TRUNCATE lawms.reports, lawms.report_sections, lawms.report_recommendations, lawms.report_versions, lawms.report_approval_steps, lawms.report_approval_history,'
      + ' lawms.report_people, lawms.report_activities, lawms.report_attachments, lawms.report_comments, lawms.report_deadline_notices, lawms.report_counters,'
      + ' lawms.report_templates, lawms.report_template_sections, lawms.report_template_steps CASCADE;',
    // Feature 10: letters.
    'TRUNCATE lawms.correspondence, lawms.correspondence_activities, lawms.correspondence_attachments, lawms.correspondence_deadline_notices,'
      + ' lawms.correspondence_counters CASCADE;',
    'TRUNCATE lawms.kpi_facts, lawms.task_evaluations, lawms.task_delay_excuses, lawms.task_time_entries, lawms.kpi_person_capacity, lawms.kpi_targets CASCADE;',
    // After the users truncate (it cascades to the settings row through updated_by_id): back to the defaults.
    'DELETE FROM lawms.work_item_settings; INSERT INTO lawms.work_item_settings (id) VALUES (1);',
    'DELETE FROM lawms.task_settings; INSERT INTO lawms.task_settings (id) VALUES (1);',
    'DELETE FROM lawms.report_settings; INSERT INTO lawms.report_settings (id) VALUES (1);',
    'DELETE FROM lawms.inbox_settings; INSERT INTO lawms.inbox_settings (id) VALUES (1);',
    `DELETE FROM lawms.kpi_settings; INSERT INTO lawms.kpi_settings (id, capacity_points, weight_simple, weight_moderate, weight_complex, light_below_percent,
      high_above_percent, due_soon_days, min_records, good_rate_percent, warn_rate_percent, default_period, evaluation_edit_days, overdue_alert_count, digest_enabled)
      VALUES (1, 20, 1, 2, 3, 60, 100, 7, 5, 85, 70, 'last_90', 7, 5, true);`,
    admin.sql,
    viewer.sql,
    reports.sql,
    wiWorker.sql,
    wiLead.sql,
    tkWorker.sql,
    tkLead.sql,
    tkReviewer.sql,
    tkReader.sql,
    inboxWorker.sql,
    kpiLead.sql,
    rpWorker.sql,
    rpLead.sql,
    coWorker.sql,
    coLead.sql,
    manager.sql,
    dcWorker.sql,
    dcLead.sql,
    dcApprover.sql,
    user(USERS.admin, [admin.id], false),
    user(USERS.manager, [admin.id], false),
    user(USERS.viewer, [viewer.id], false),
    user(USERS.fresh, [viewer.id], true),
    user(USERS.photoF, [viewer.id], false),
    user(USERS.photoM, [viewer.id], false),
    user(USERS.titled, [viewer.id], false),
    user(USERS.away, [viewer.id], false),
    user(USERS.supervisor, [viewer.id], false),
    user(USERS.configAdmin, [admin.id], false),
    user(USERS.titleAdmin, [admin.id], false),
    user(USERS.supervised, [viewer.id], false),
    user(USERS.notified, [viewer.id], false),
    user(USERS.notified2, [viewer.id], false),
    user(USERS.notifAdmin, [admin.id], false),
    user(USERS.reloader, [viewer.id], false),
    user(USERS.wiOwner, [wiWorker.id], false),
    user(USERS.wiMember, [wiWorker.id], false),
    user(USERS.wiLead, [wiLead.id], false),
    user(USERS.wiManager, [admin.id], false),
    user(USERS.wiOutsider, [wiWorker.id], false),
    user(USERS.wiPhone, [wiWorker.id], false),
    user(USERS.tkWorker, [tkWorker.id], false),
    user(USERS.tkLead, [tkLead.id], false),
    user(USERS.tkReviewer, [tkReviewer.id], false),
    user(USERS.tkOutsider, [tkReader.id], false),
    user(USERS.tkShots, [admin.id], false),
    user(USERS.inboxA, [inboxWorker.id], false),
    user(USERS.inboxB, [inboxWorker.id], false),
    user(USERS.inboxC, [inboxWorker.id], false),
    user(USERS.inboxMgr, [admin.id], false),
    user(USERS.inboxOut, [inboxWorker.id], false),
    user(USERS.kpiLead, [kpiLead.id], false),
    user(USERS.kpiWorker, [tkWorker.id], false),
    user(USERS.kpiHelper, [tkWorker.id], false),
    user(USERS.kpiMgr, [admin.id], false),
    user(USERS.rpAuthor, [rpWorker.id], false),
    user(USERS.rpLead, [rpLead.id], false),
    user(USERS.rpChief, [rpLead.id], false),
    user(USERS.rpOut, [rpLead.id], false),
    user(USERS.rpMgr, [admin.id], false),
    user(USERS.coReg, [coWorker.id], false),
    user(USERS.coResp, [coWorker.id], false),
    user(USERS.coAppr, [coLead.id], false),
    user(USERS.coMgr, [admin.id], false),
    user(USERS.coOut, [coWorker.id], false),
    user(USERS.rrMgr, [manager.id], false),
    user(USERS.rrPlain, [], false),
    user(USERS.dcEmp, [dcWorker.id], false),
    user(USERS.dcLead, [dcLead.id], false),
    user(USERS.dcAppr, [dcApprover.id], false),
    user(USERS.dcMgr, [manager.id], false),
    user(USERS.dcOut, [dcWorker.id], false),
    user(USERS.dcNamed, [], false),
    pendingAction(USERS.notified.email, 'TSK-118', 'Review the supply contract', 'مراجعة عقد التوريد', 'urgent', '/profile', 30, 1),
    pendingAction(USERS.notified.email, 'WI-2026-041', 'Reply to the ministry letter', 'الرد على مراسلة الوزارة', 'high', '/overview', 20, 0),
    'COMMIT;',
  ].join('\n');
  execFileSync('psql', [db, '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql, stdio: ['pipe', 'inherit', 'inherit'] });
}
