import { Route, Routes } from '@angular/router';
import { authGuard, guestGuard, passwordChangeGuard, permissionGuard } from './core/auth/auth.guards';
import { P } from './core/auth/permissions';
import { NAV } from './layout/nav';

const BUILT = new Set(['/work-items', '/admin/deleted-records', '/overview', '/admin/users', '/admin/roles', '/admin/job-titles', '/admin/configuration', '/admin/audit', '/audit/supervised', '/admin/notifications', '/tasks', '/inbox', '/dashboard', '/workload', '/performance', '/reports', '/admin/templates', '/correspondence', '/documents', '/handovers']);

/** Screens of later features: same route and permission as the menu, showing a "coming soon" page (06-frontend §5). */
const placeholders: Route[] = NAV.flatMap((g) => g.items)
  .filter((i) => !BUILT.has(i.route))
  .map((i) => ({
    path: i.route.slice(1),
    canMatch: i.permission || i.anyPermission ? [permissionGuard] : [],
    data: { title: i.label, kind: 'placeholder', permissions: i.permission ? [i.permission] : [], anyPermissions: i.anyPermission ?? [] },
    loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent),
  }));

export const routes: Routes = [
  {
    path: 'auth',
    children: [
      { path: 'login', canMatch: [guestGuard], loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent) },
      { path: 'forgot-password', canMatch: [guestGuard], loadComponent: () => import('./features/auth/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
      { path: 'reset-password', canMatch: [guestGuard], loadComponent: () => import('./features/auth/reset-password/reset-password.component').then((m) => m.ResetPasswordComponent) },
      { path: 'change-password', canMatch: [authGuard], loadComponent: () => import('./features/auth/change-password/change-password.component').then((m) => m.ChangePasswordComponent) },
      { path: '', pathMatch: 'full', redirectTo: 'login' },
    ],
  },
  {
    // The print layout has no app chrome (06-frontend §1).
    path: 'reports/:reference/print', canMatch: [authGuard, passwordChangeGuard], data: { title: 'nav.reports' },
    loadComponent: () => import('./features/reports/print/report-print.component').then((m) => m.ReportPrintComponent),
  },
  {
    path: '',
    canMatch: [authGuard, passwordChangeGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      { path: 'overview', data: { title: 'nav.overview' }, loadComponent: () => import('./features/kpis/overview/overview-kpis.component').then((m) => m.OverviewKpisComponent) },
      {
        path: 'dashboard', canMatch: [permissionGuard], data: { title: 'nav.dashboard', permissions: [P.dashboard.view] },
        loadComponent: () => import('./features/kpis/dashboard/dashboard-page.component').then((m) => m.DashboardPageComponent),
      },
      {
        path: 'workload', canMatch: [permissionGuard], data: { title: 'nav.workload', permissions: [P.workload.view] },
        loadComponent: () => import('./features/kpis/workload/workload-page.component').then((m) => m.WorkloadPageComponent),
      },
      {
        // workload.view or the person themself: the API answers 403 otherwise (06-frontend §2).
        path: 'workload/:userId', data: { title: 'nav.workload' },
        loadComponent: () => import('./features/kpis/workload/person-workload.component').then((m) => m.PersonWorkloadComponent),
      },
      { path: 'performance', data: { title: 'nav.performance' }, loadComponent: () => import('./features/kpis/performance/my-performance.component').then((m) => m.MyPerformanceComponent) },
      {
        path: 'performance/team', canMatch: [permissionGuard], data: { title: 'performance.teamTitle', permissions: [P.performance.viewTeam] },
        loadComponent: () => import('./features/kpis/performance/team-performance.component').then((m) => m.TeamPerformanceComponent),
      },
      {
        path: 'performance/:userId', data: { title: 'nav.performance' },
        loadComponent: () => import('./features/kpis/performance/person-performance.component').then((m) => m.PersonPerformanceComponent),
      },
      {
        path: 'handovers', canMatch: [permissionGuard],
        data: { title: 'nav.handovers', anyPermissions: [P.workItems.transfer, P.correspondence.manage, P.reports.manage, P.documents.manage] },
        loadComponent: () => import('./features/handovers/handovers.component').then((m) => m.HandoversComponent),
      },
      { path: 'profile', data: { title: 'userMenu.account' }, loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent) },
      {
        path: 'admin/users', canMatch: [permissionGuard], data: { title: 'nav.users', permissions: [P.users.read] },
        loadComponent: () => import('./features/admin/users/users-list.component').then((m) => m.UsersListComponent),
      },
      {
        path: 'admin/users/:id', canMatch: [permissionGuard], data: { title: 'nav.users', permissions: [P.users.read] },
        loadComponent: () => import('./features/admin/users/user-detail.component').then((m) => m.UserDetailComponent),
      },
      {
        path: 'admin/roles', canMatch: [permissionGuard], data: { title: 'nav.roles', permissions: [P.roles.read] },
        loadComponent: () => import('./features/admin/roles/roles.component').then((m) => m.RolesComponent),
      },
      {
        path: 'admin/job-titles', canMatch: [permissionGuard], data: { title: 'nav.jobTitles', permissions: [P.jobTitles.read] },
        loadComponent: () => import('./features/admin/job-titles/job-titles.component').then((m) => m.JobTitlesComponent),
      },
      {
        path: 'admin/job-titles/:id', canMatch: [permissionGuard], data: { title: 'nav.jobTitles', permissions: [P.jobTitles.read] },
        loadComponent: () => import('./features/admin/job-titles/job-title-detail.component').then((m) => m.JobTitleDetailComponent),
      },
      {
        path: 'admin/configuration', canMatch: [permissionGuard], data: { title: 'nav.configuration', permissions: [P.configuration.manage] },
        loadComponent: () => import('./features/configuration/configuration.component').then((m) => m.ConfigurationComponent),
      },
      {
        path: 'admin/audit', canMatch: [permissionGuard], data: { title: 'nav.audit', permissions: [P.audit.read] },
        loadComponent: () => import('./features/audit/audit-log.component').then((m) => m.AuditLogComponent),
      },
      {
        path: 'admin/audit/settings', canMatch: [permissionGuard], data: { title: 'audit.settings.title', permissions: [P.audit.configure] },
        loadComponent: () => import('./features/audit/audit-settings.component').then((m) => m.AuditSettingsComponent),
      },
      {
        // Any signed-in user: the API shows the entry with audit.read, your own with audit.view_own, or a supervised employee's.
        path: 'audit/entries/:id', data: { title: 'audit.detail.panelTitle' },
        loadComponent: () => import('./features/audit/audit-detail.component').then((m) => m.AuditDetailComponent),
      },
      {
        path: 'audit/supervised', data: { title: 'nav.supervised', scope: 'supervised' },
        loadComponent: () => import('./features/audit/audit-log.component').then((m) => m.AuditLogComponent),
      },
      {
        path: 'notifications', data: { title: 'notifications.title' },
        loadComponent: () => import('./features/notifications/notifications-page.component').then((m) => m.NotificationsPageComponent),
      },
      {
        path: 'notifications/preferences', data: { title: 'notifications.preferences.title' },
        loadComponent: () => import('./features/notifications/preferences/my-preferences.page').then((m) => m.MyPreferencesPage),
      },
      {
        path: 'admin/notifications', canMatch: [permissionGuard],
        data: { title: 'nav.notificationSettings', anyPermissions: [P.notifications.configure, P.notifications.viewDeliveries] },
        loadComponent: () => import('./features/admin/notifications/notification-settings.component').then((m) => m.NotificationSettingsComponent),
      },
      // Record pages carry no permission: being assigned to a restricted record is enough, so the API decides. The lists match
      // their own address only, or their permission would close the record pages too.
      {
        path: 'work-items', pathMatch: 'full', canMatch: [permissionGuard], data: { title: 'nav.workItems', permissions: [P.workItems.read] },
        loadComponent: () => import('./features/work-items/list/work-items-list.component').then((m) => m.WorkItemsListComponent),
      },
      {
        path: 'work-items/new', canMatch: [permissionGuard], data: { title: 'workItems.create.title', permissions: [P.workItems.read, P.workItems.create] },
        loadComponent: () => import('./features/work-items/create/create-work-item.component').then((m) => m.CreateWorkItemComponent),
      },
      {
        path: 'work-items/:reference', data: { title: 'nav.workItems' },
        loadComponent: () => import('./features/work-items/detail/work-item-detail.component').then((m) => m.WorkItemDetailComponent),
      },
      {
        path: 'inbox', canMatch: [permissionGuard], data: { title: 'nav.inbox', permissions: [P.inbox.read] },
        loadComponent: () => import('./features/inbox/inbox-page/inbox-page.component').then((m) => m.InboxPageComponent),
      },
      {
        path: 'inbox/:reference', canMatch: [permissionGuard], data: { title: 'nav.inbox', permissions: [P.inbox.read] },
        loadComponent: () => import('./features/inbox/routing-detail/routing-detail.component').then((m) => m.RoutingDetailComponent),
      },
      {
        path: 'reports', pathMatch: 'full', canMatch: [permissionGuard], data: { title: 'nav.reports', permissions: [P.reports.read] },
        loadComponent: () => import('./features/reports/list/reports-list.component').then((m) => m.ReportsListComponent),
      },
      {
        path: 'reports/new', canMatch: [permissionGuard], data: { title: 'reports.create.title', permissions: [P.reports.read, P.reports.create] },
        loadComponent: () => import('./features/reports/create/create-report.component').then((m) => m.CreateReportComponent),
      },
      {
        path: 'reports/:reference', data: { title: 'nav.reports' },
        loadComponent: () => import('./features/reports/detail/report-detail.component').then((m) => m.ReportDetailComponent),
      },
      {
        path: 'reports/:reference/versions/:n', data: { title: 'nav.reports' },
        loadComponent: () => import('./features/reports/detail/report-detail.component').then((m) => m.ReportDetailComponent),
      },
      {
        path: 'correspondence', pathMatch: 'full', canMatch: [permissionGuard], data: { title: 'nav.correspondence', permissions: [P.correspondence.read] },
        loadComponent: () => import('./features/correspondence/list/correspondence-list.component').then((m) => m.CorrespondenceListComponent),
      },
      {
        path: 'correspondence/new', canMatch: [permissionGuard], data: { title: 'correspondence.create.title', permissions: [P.correspondence.read, P.correspondence.create] },
        loadComponent: () => import('./features/correspondence/create/register-letter.component').then((m) => m.RegisterLetterComponent),
      },
      {
        path: 'correspondence/:reference', data: { title: 'nav.correspondence' },
        loadComponent: () => import('./features/correspondence/detail/letter-detail.component').then((m) => m.LetterDetailComponent),
      },
      {
        path: 'documents', pathMatch: 'full', canMatch: [permissionGuard], data: { title: 'nav.documents', permissions: [P.documents.read] },
        loadComponent: () => import('./features/documents/list/documents-list.component').then((m) => m.DocumentsListComponent),
      },
      {
        path: 'documents/new', canMatch: [permissionGuard], data: { title: 'documents.create.title', permissions: [P.documents.read, P.documents.create] },
        loadComponent: () => import('./features/documents/create/add-document.component').then((m) => m.AddDocumentComponent),
      },
      {
        path: 'documents/:reference', data: { title: 'nav.documents' },
        loadComponent: () => import('./features/documents/detail/document-detail.component').then((m) => m.DocumentDetailComponent),
      },
      {
        path: 'admin/templates', canMatch: [permissionGuard], data: { title: 'nav.templates', permissions: [P.reportTemplates.manage] },
        loadComponent: () => import('./features/reports/templates/report-templates.component').then((m) => m.ReportTemplatesComponent),
      },
      {
        path: 'tasks', pathMatch: 'full', canMatch: [permissionGuard], data: { title: 'nav.tasks', permissions: [P.tasks.read] },
        loadComponent: () => import('./features/tasks/list/tasks-list.component').then((m) => m.TasksListComponent),
      },
      {
        path: 'tasks/board', canMatch: [permissionGuard], data: { title: 'tasks.board.title', permissions: [P.tasks.read] },
        loadComponent: () => import('./features/tasks/board/task-board.component').then((m) => m.TaskBoardComponent),
      },
      {
        path: 'tasks/new', canMatch: [permissionGuard], data: { title: 'tasks.create.title', permissions: [P.tasks.read, P.tasks.create] },
        loadComponent: () => import('./features/tasks/create/create-task.component').then((m) => m.CreateTaskComponent),
      },
      {
        path: 'tasks/:reference', data: { title: 'nav.tasks' },
        loadComponent: () => import('./features/tasks/detail/task-detail.component').then((m) => m.TaskDetailComponent),
      },
      {
        path: 'calendar', canMatch: [permissionGuard], data: { title: 'calendar.title', permissions: [P.tasks.read] },
        loadComponent: () => import('./features/tasks/calendar/calendar.component').then((m) => m.CalendarComponent),
      },
      {
        path: 'calendar/new', canMatch: [permissionGuard], data: { title: 'calendar.event.new', permissions: [P.tasks.read, P.tasks.create] },
        loadComponent: () => import('./features/tasks/calendar/event-form.component').then((m) => m.EventFormComponent),
      },
      {
        path: 'calendar/events/:id', canMatch: [permissionGuard], data: { title: 'calendar.event.title', permissions: [P.tasks.read] },
        loadComponent: () => import('./features/tasks/calendar/event-form.component').then((m) => m.EventFormComponent),
      },
      {
        path: 'admin/deleted-records', canMatch: [permissionGuard], data: { title: 'nav.deletedRecords', anyPermissions: [P.workItems.delete, P.audit.read] },
        loadComponent: () => import('./features/work-items/deleted/deleted-records.component').then((m) => m.DeletedRecordsComponent),
      },
      {
        path: 'admin/deleted-records/:id', canMatch: [permissionGuard], data: { title: 'nav.deletedRecords', anyPermissions: [P.workItems.delete, P.audit.read] },
        loadComponent: () => import('./features/work-items/deleted/deleted-records.component').then((m) => m.DeletedRecordPageComponent),
      },
      ...placeholders,
      { path: 'forbidden', data: { title: 'pages.forbiddenTitle', kind: 'forbidden' }, loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent) },
      { path: '**', data: { title: 'pages.notFoundTitle', kind: 'notFound' }, loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent) },
    ],
  },
];
