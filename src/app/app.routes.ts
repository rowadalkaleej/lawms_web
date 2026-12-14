import { Route, Routes } from '@angular/router';
import { authGuard, guestGuard, passwordChangeGuard, permissionGuard } from './core/auth/auth.guards';
import { P } from './core/auth/permissions';
import { NAV } from './layout/nav';

const BUILT = new Set(['/overview', '/admin/users', '/admin/roles']);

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
    path: '',
    canMatch: [authGuard, passwordChangeGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      { path: 'overview', data: { title: 'nav.overview', kind: 'overview' }, loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent) },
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
      ...placeholders,
      { path: 'forbidden', data: { title: 'pages.forbiddenTitle', kind: 'forbidden' }, loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent) },
      { path: '**', data: { title: 'pages.notFoundTitle', kind: 'notFound' }, loadComponent: () => import('./shared/status-page.component').then((m) => m.StatusPageComponent) },
    ],
  },
];
