import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiError } from '../http/api-error';
import { AuthApi } from './auth.api';
import { AuthResponse } from './auth.models';
import { AuthSession } from './auth.session';
import { AuthStore } from './auth.store';
import { makeUser } from '../../testing/fixtures';
import { TokenStorage } from './token.storage';

function response(token: string, permissions: string[] = []): AuthResponse {
  const in10 = new Date(Date.now() + 600_000).toISOString();
  return { accessToken: token, accessTokenExpiresAt: in10, sessionExpiresAt: in10, mustChangePassword: false, user: makeUser(permissions) };
}

describe('AuthSession', () => {
  const api = { refresh: vi.fn(), login: vi.fn(), logout: vi.fn(), logoutEverywhere: vi.fn(), changePassword: vi.fn() };
  let session: AuthSession;
  let tokens: TokenStorage;
  let store: AuthStore;
  let router: Router;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthApi, useValue: api }] });
    session = TestBed.inject(AuthSession);
    tokens = TestBed.inject(TokenStorage);
    store = TestBed.inject(AuthStore);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => session.ngOnDestroy());

  it('shares one refresh between concurrent callers (single-flight)', async () => {
    const reply = new Subject<AuthResponse>();
    api.refresh.mockReturnValue(reply);
    const a = session.refresh();
    const b = session.refresh();
    await vi.waitFor(() => expect(api.refresh).toHaveBeenCalledTimes(1));
    reply.next(response('t2', ['users.read']));
    reply.complete();
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(tokens.token).toBe('t2');
    expect(store.has('users.read')).toBe(true);
  });

  it('silent restore clears state without navigating when there is no session', async () => {
    api.refresh.mockReturnValue(throwError(() => new ApiError(401, 'Auth.InvalidRefreshToken')));
    await session.restore();
    expect(store.isAuthenticated()).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('ends the session and goes to sign-in when the refresh token was reused', async () => {
    store.setUser(makeUser());
    tokens.set('t1', Date.now() + 600_000);
    api.refresh.mockReturnValue(throwError(() => new ApiError(401, 'Auth.RefreshTokenReused')));
    expect(await session.refresh()).toBe(false);
    expect(tokens.token).toBeNull();
    expect(store.isAuthenticated()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], { queryParams: { reason: 'sessionEnded' } });
  });

  it('keeps the session on a network error', async () => {
    store.setUser(makeUser());
    tokens.set('t1', Date.now() + 600_000);
    api.refresh.mockReturnValue(throwError(() => new ApiError(0, 'General.Network')));
    await expect(session.refresh()).rejects.toBeInstanceOf(ApiError);
    expect(tokens.token).toBe('t1');
    expect(store.isAuthenticated()).toBe(true);
  });

  it('logout clears memory even when the API call fails', async () => {
    store.setUser(makeUser());
    tokens.set('t1', Date.now() + 600_000);
    api.logout.mockReturnValue(throwError(() => new ApiError(0, 'General.Network')));
    await session.logout();
    expect(tokens.token).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], { queryParams: { reason: 'signedOut' } });
  });

  it('never writes the token to web storage', async () => {
    api.login.mockReturnValue(of(response('secret-token')));
    await session.login('a@rais.test', 'x');
    const stored = [...Object.keys(localStorage).map((k) => localStorage.getItem(k)), ...Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k))];
    expect(stored.join('|')).not.toContain('secret-token');
    expect(JSON.stringify(tokens)).not.toContain('secret-token');
  });
});
