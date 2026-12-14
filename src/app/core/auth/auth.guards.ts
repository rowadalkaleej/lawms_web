import { inject } from '@angular/core';
import { CanMatchFn, Route, Router, UrlSegment } from '@angular/router';
import { AuthStore } from './auth.store';

function attemptedUrl(router: Router, segments: UrlSegment[]): string {
  return router.currentNavigation()?.initialUrl.toString() ?? '/' + segments.map((s) => s.path).join('/');
}

/** Signed in, else to the sign-in page with a return URL. */
export const authGuard: CanMatchFn = (_route: Route, segments: UrlSegment[]) => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (store.isAuthenticated()) return true;
  const returnUrl = attemptedUrl(router, segments);
  return router.createUrlTree(['/auth/login'], { queryParams: returnUrl && returnUrl !== '/' ? { returnUrl } : {} });
};

/** Sign-in and password-reset pages only while signed out. */
export const guestGuard: CanMatchFn = () => {
  const store = inject(AuthStore);
  return store.isAuthenticated() ? inject(Router).createUrlTree(['/']) : true;
};

/** While the API says the password must change, every app page leads to the change-password page. */
export const passwordChangeGuard: CanMatchFn = () => {
  const store = inject(AuthStore);
  return store.mustChangePassword() ? inject(Router).createUrlTree(['/auth/change-password']) : true;
};

/** `data.permissions`: all required; `data.anyPermissions`: at least one. Else the 403 page. */
export const permissionGuard: CanMatchFn = (route: Route) => {
  const store = inject(AuthStore);
  const all = (route.data?.['permissions'] as string[] | undefined) ?? [];
  const any = (route.data?.['anyPermissions'] as string[] | undefined) ?? [];
  const ok = store.hasAll(all) && (any.length === 0 || store.hasAny(any));
  return ok ? true : inject(Router).createUrlTree(['/forbidden']);
};
