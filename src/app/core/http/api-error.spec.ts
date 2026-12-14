import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ApiError } from './api-error';

describe('ApiError.from', () => {
  it('reads code, field errors and metadata from ProblemDetails', () => {
    const e = ApiError.from(new HttpErrorResponse({
      status: 423,
      error: { type: 'x', title: 't', status: 423, code: 'Auth.LockedOut', lockoutEnd: '2030-01-01T00:00:00Z', errors: { Password: ['bad'] } },
    }));
    expect(e.code).toBe('Auth.LockedOut');
    expect(e.errors).toEqual({ Password: ['bad'] });
    expect(e.lockoutEnd?.toISOString()).toBe('2030-01-01T00:00:00.000Z');
    expect(e.extras['title']).toBeUndefined();
  });

  it('reads Retry-After and WWW-Authenticate headers', () => {
    const headers = new HttpHeaders({ 'Retry-After': '30', 'WWW-Authenticate': 'Bearer error="invalid_token", error_description="permissions_changed"' });
    const e = ApiError.from(new HttpErrorResponse({ status: 401, headers, error: null }));
    expect(e.code).toBe('General.Unauthorized');
    expect(e.retryAfterSeconds).toBe(30);
    expect(e.permissionsChanged).toBe(true);
  });

  it.each([[0, 'General.Network'], [403, 'Permission.Missing'], [404, 'General.NotFound'], [500, 'General.Server'], [418, 'General.Unknown']])(
    'falls back for status %i to %s', (status, code) => {
      expect(ApiError.from(new HttpErrorResponse({ status, error: 'oops' })).code).toBe(code);
    });
});
