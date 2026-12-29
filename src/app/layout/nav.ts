import { IconName } from '../core/ui/icons';
import { P, Permission } from '../core/auth/permissions';

export interface NavItem {
  route: string;
  icon: IconName;
  label: string;
  /** All of these are required. */
  permission?: Permission;
  /** At least one of these is required. */
  anyPermission?: readonly Permission[];
  /** Shown only to audit supervisors (me.supervisesCount > 0, feature 03 Q13). */
  supervisorOnly?: boolean;
  /** Shows a count next to the label (feature 07 W2): 'inbox' = open routings and reviews waiting for me. */
  badgeKey?: 'inbox';
}

export interface NavGroup {
  label: string;
  icon: IconName;
  items: NavItem[];
}

/** Same screens and permissions as the prototype (01-business-context §5, 06-frontend §5–6). */
export const NAV: NavGroup[] = [
  {
    label: 'nav.workspace',
    icon: 'home',
    items: [
      { route: '/overview', icon: 'home', label: 'nav.overview' },
      { route: '/inbox', icon: 'inbox', label: 'nav.inbox', permission: P.inbox.read, badgeKey: 'inbox' },
      { route: '/tasks', icon: 'tasks', label: 'nav.tasks', permission: P.tasks.read },
      { route: '/work-items', icon: 'briefcase', label: 'nav.workItems', permission: P.workItems.read },
      { route: '/reports', icon: 'report', label: 'nav.reports', permission: P.reports.read },
      { route: '/correspondence', icon: 'mail', label: 'nav.correspondence', permission: P.correspondence.read },
      { route: '/documents', icon: 'folder', label: 'nav.documents', permission: P.documents.read },
      { route: '/approvals', icon: 'approve', label: 'nav.approvals' },
      { route: '/performance', icon: 'gauge', label: 'nav.performance' },
    ],
  },
  {
    label: 'nav.management',
    icon: 'chart',
    items: [
      { route: '/dashboard', icon: 'grid', label: 'nav.dashboard', permission: P.dashboard.view },
      { route: '/workload', icon: 'chart', label: 'nav.workload', permission: P.workload.view },
      { route: '/management-reports', icon: 'report', label: 'nav.managementReports', permission: P.managementReports.view },
      { route: '/handovers', icon: 'transfer', label: 'nav.handovers', anyPermission: [P.workItems.transfer, P.correspondence.manage, P.reports.manage, P.documents.manage] },
      { route: '/audit/supervised', icon: 'history', label: 'nav.supervised', supervisorOnly: true },
    ],
  },
  {
    label: 'nav.administration',
    icon: 'settings',
    items: [
      { route: '/admin/users', icon: 'users', label: 'nav.users', permission: P.users.read },
      { route: '/admin/roles', icon: 'shield', label: 'nav.roles', permission: P.roles.read },
      { route: '/admin/job-titles', icon: 'badge', label: 'nav.jobTitles', permission: P.jobTitles.read },
      { route: '/admin/configuration', icon: 'sliders', label: 'nav.configuration', permission: P.configuration.manage },
      { route: '/admin/templates', icon: 'template', label: 'nav.templates', permission: P.reportTemplates.manage },
      { route: '/admin/audit', icon: 'history', label: 'nav.audit', permission: P.audit.read },
      { route: '/admin/deleted-records', icon: 'trash', label: 'nav.deletedRecords', anyPermission: [P.workItems.delete, P.audit.read] },
      { route: '/admin/notifications', icon: 'bell', label: 'nav.notificationSettings', anyPermission: [P.notifications.configure, P.notifications.viewDeliveries] },
    ],
  },
];

/** Groups with no visible item are hidden, like the prototype. */
export function visibleNav(has: (p: string) => boolean, supervises = false): NavGroup[] {
  return NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (!i.permission || has(i.permission)) && (!i.anyPermission || i.anyPermission.some(has)) && (!i.supervisorOnly || supervises)),
  })).filter((g) => g.items.length > 0);
}

/** Phone tab bar: these first, filled up from the menu order when the user cannot see one of them. */
export const PHONE_TAB_ROUTES = ['/overview', '/inbox', '/tasks', '/admin/users'];
export const PHONE_TAB_COUNT = 4;
/** Tablet and foldable rail. */
export const RAIL_ROUTES = ['/overview', '/inbox', '/tasks', '/work-items', '/reports', '/admin/users', '/admin/roles'];
export const RAIL_COUNT = 7;

/** The visible items for a short bar: preferred routes first (in that order), then the rest of the menu. */
export function primaryItems(groups: NavGroup[], preferred: readonly string[], count: number): NavItem[] {
  const all = groups.flatMap((g) => g.items);
  const first = preferred.map((r) => all.find((i) => i.route === r)).filter((i): i is NavItem => !!i);
  return [...first, ...all.filter((i) => !first.includes(i))].slice(0, count);
}

/** True when the URL belongs to one of the items (the item itself or a page under it). */
export function urlIn(url: string, items: readonly NavItem[]): boolean {
  const path = url.split(/[?#]/)[0];
  return items.some((i) => path === i.route || path.startsWith(i.route + '/'));
}
