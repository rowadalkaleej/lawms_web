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
}

export interface NavGroup {
  label: string;
  /** Workspace items show as pills in the top bar; other groups open as a menu. */
  inline: boolean;
  icon: IconName;
  items: NavItem[];
}

/** Same screens and permissions as the prototype (01-business-context §5, 06-frontend §5–6). */
export const NAV: NavGroup[] = [
  {
    label: 'nav.workspace',
    inline: true,
    icon: 'home',
    items: [
      { route: '/overview', icon: 'home', label: 'nav.overview' },
      { route: '/inbox', icon: 'inbox', label: 'nav.inbox', permission: P.inbox.read },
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
    inline: false,
    icon: 'chart',
    items: [
      { route: '/dashboard', icon: 'grid', label: 'nav.dashboard', permission: P.dashboard.view },
      { route: '/workload', icon: 'chart', label: 'nav.workload', permission: P.workload.view },
      { route: '/management-reports', icon: 'report', label: 'nav.managementReports', permission: P.managementReports.view },
    ],
  },
  {
    label: 'nav.administration',
    inline: false,
    icon: 'settings',
    items: [
      { route: '/admin/users', icon: 'users', label: 'nav.users', permission: P.users.read },
      { route: '/admin/roles', icon: 'shield', label: 'nav.roles', permission: P.roles.read },
      { route: '/admin/configuration', icon: 'sliders', label: 'nav.configuration', permission: P.configuration.manage },
      { route: '/admin/templates', icon: 'template', label: 'nav.templates', permission: P.reportTemplates.manage },
      { route: '/admin/audit', icon: 'history', label: 'nav.audit', permission: P.audit.read },
    ],
  },
];

/** Groups with no visible item are hidden, like the prototype. */
export function visibleNav(has: (p: string) => boolean): NavGroup[] {
  return NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (!i.permission || has(i.permission)) && (!i.anyPermission || i.anyPermission.some(has))),
  })).filter((g) => g.items.length > 0);
}
