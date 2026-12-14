import { HttpErrorResponse } from '@angular/common/http';

/**
 * A failed API call, read from the RFC 9457 ProblemDetails the API returns:
 * `code` (e.g. `Auth.LockedOut`), `errors` (field → messages) and any metadata
 * such as `lockoutEnd` or `retryAfter`.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly errors: Record<string, string[]> = {},
    readonly extras: Record<string, unknown> = {},
    readonly wwwAuthenticate: string | null = null,
  ) {
    super(code);
    this.name = 'ApiError';
  }

  /** The 401 the API sends when the token's permission stamp is stale (R13). */
  get permissionsChanged(): boolean {
    return (this.wwwAuthenticate ?? '').includes('permissions_changed');
  }

  get lockoutEnd(): Date | null {
    const value = this.extras['lockoutEnd'];
    return typeof value === 'string' ? new Date(value) : null;
  }

  get retryAfterSeconds(): number | null {
    const value = this.extras['retryAfter'];
    return typeof value === 'number' ? value : null;
  }

  static from(response: HttpErrorResponse): ApiError {
    if (response.error instanceof ApiError) return response.error;
    const body = (response.error ?? {}) as Record<string, unknown>;
    const isProblem = typeof body === 'object' && body !== null && typeof body['code'] === 'string';
    const code = isProblem ? (body['code'] as string) : fallbackCode(response.status);
    const errors = isProblem && typeof body['errors'] === 'object' && body['errors'] !== null
      ? (body['errors'] as Record<string, string[]>)
      : {};
    const extras: Record<string, unknown> = {};
    if (isProblem) {
      for (const [key, value] of Object.entries(body)) {
        if (!['code', 'errors', 'type', 'title', 'status', 'detail', 'instance', 'traceId'].includes(key)) {
          extras[key] = value;
        }
      }
    }
    const retryHeader = response.headers?.get('Retry-After');
    if (extras['retryAfter'] === undefined && retryHeader && !Number.isNaN(Number(retryHeader))) {
      extras['retryAfter'] = Number(retryHeader);
    }
    return new ApiError(response.status, code, errors, extras, response.headers?.get('WWW-Authenticate') ?? null);
  }
}

function fallbackCode(status: number): string {
  switch (status) {
    case 0: return 'General.Network';
    case 401: return 'General.Unauthorized';
    case 403: return 'Permission.Missing';
    case 404: return 'General.NotFound';
    case 429: return 'Auth.TooManyAttempts';
    default: return status >= 500 ? 'General.Server' : 'General.Unknown';
  }
}
