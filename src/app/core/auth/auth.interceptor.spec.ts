import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../http/api-error';
import { problemInterceptor } from '../http/problem.interceptor';
import { authInterceptor } from './auth.interceptor';
import { AuthSession } from './auth.session';
import { TokenStorage } from './token.storage';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let tokens: TokenStorage;
  const session = { refresh: vi.fn<() => Promise<boolean>>(), markPasswordChangeRequired: vi.fn(), end: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, problemInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthSession, useValue: session },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenStorage);
    tokens.set('t1', Date.now() + 600_000);
  });

  afterEach(() => backend.verify());

  it('adds the bearer token to API calls only', async () => {
    const api = firstValueFrom(http.get('/api/users'));
    const req = backend.expectOne('/api/users');
    expect(req.request.headers.get('Authorization')).toBe('Bearer t1');
    req.flush([]);
    await api;

    const other = firstValueFrom(http.get('https://elsewhere.test/x'));
    const req2 = backend.expectOne('https://elsewhere.test/x');
    expect(req2.request.headers.has('Authorization')).toBe(false);
    req2.flush({});
    await other;
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    session.refresh.mockImplementation(async () => { tokens.set('t2', Date.now() + 600_000); return true; });
    const call = firstValueFrom(http.get('/api/users'));
    backend.expectOne('/api/users').flush({ code: 'General.Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await vi.waitFor(() => expect(session.refresh).toHaveBeenCalledTimes(1));
    const retry = backend.expectOne('/api/users');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer t2');
    retry.flush({ ok: true });
    expect(await call).toEqual({ ok: true });
  });

  it('does not loop when the retry is also 401', async () => {
    session.refresh.mockResolvedValue(true);
    const call = firstValueFrom(http.get('/api/users'));
    backend.expectOne('/api/users').flush(null, { status: 401, statusText: 'Unauthorized' });
    await vi.waitFor(() => expect(session.refresh).toHaveBeenCalled());
    backend.expectOne('/api/users').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toBeInstanceOf(ApiError);
    expect(session.refresh).toHaveBeenCalledTimes(1);
  });

  it('fails the call when the refresh says the session is over', async () => {
    session.refresh.mockResolvedValue(false);
    const call = firstValueFrom(http.get('/api/users'));
    backend.expectOne('/api/users').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toMatchObject({ status: 401 });
  });

  it('sends the user to change password on PasswordChangeRequired', async () => {
    const call = firstValueFrom(http.get('/api/users'));
    backend.expectOne('/api/users').flush({ code: 'Auth.PasswordChangeRequired' }, { status: 403, statusText: 'Forbidden' });
    await expect(call).rejects.toMatchObject({ code: 'Auth.PasswordChangeRequired' });
    expect(session.markPasswordChangeRequired).toHaveBeenCalled();
  });
});
