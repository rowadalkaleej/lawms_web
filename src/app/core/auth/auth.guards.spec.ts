import { TestBed } from '@angular/core/testing';
import { Route, Router, UrlSegment, UrlTree, provideRouter } from '@angular/router';
import { authGuard, guestGuard, passwordChangeGuard, permissionGuard } from './auth.guards';
import { AuthStore } from './auth.store';
import { makeUser } from '../../testing/fixtures';

describe('auth guards', () => {
  let store: AuthStore;
  let router: Router;
  const run = (guard: typeof authGuard, route: Route = {}, segments: UrlSegment[] = []) =>
    TestBed.runInInjectionContext(() => guard(route, segments, {} as never));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(AuthStore);
    router = TestBed.inject(Router);
  });

  it('authGuard sends a signed-out visitor to sign-in with the return URL', () => {
    const result = run(authGuard, {}, [new UrlSegment('admin', {}), new UrlSegment('users', {})]) as UrlTree;
    expect(router.serializeUrl(result)).toBe('/auth/login?returnUrl=%2Fadmin%2Fusers');
  });

  it('authGuard lets a signed-in user through, guestGuard does not', () => {
    store.setUser(makeUser());
    expect(run(authGuard)).toBe(true);
    expect(router.serializeUrl(run(guestGuard) as UrlTree)).toBe('/');
  });

  it('passwordChangeGuard leads to the change-password page while required', () => {
    store.setUser(makeUser([], { mustChangePassword: true }));
    expect(router.serializeUrl(run(passwordChangeGuard) as UrlTree)).toBe('/auth/change-password');
    store.patchUser({ mustChangePassword: false });
    expect(run(passwordChangeGuard)).toBe(true);
  });

  it('permissionGuard checks all and any permissions', () => {
    store.setUser(makeUser(['users.read']));
    expect(run(permissionGuard, { data: { permissions: ['users.read'] } })).toBe(true);
    expect(router.serializeUrl(run(permissionGuard, { data: { permissions: ['users.read', 'roles.read'] } }) as UrlTree)).toBe('/forbidden');
    expect(run(permissionGuard, { data: { anyPermissions: ['roles.read', 'users.read'] } })).toBe(true);
    expect(router.serializeUrl(run(permissionGuard, { data: { anyPermissions: ['roles.read'] } }) as UrlTree)).toBe('/forbidden');
  });
});
