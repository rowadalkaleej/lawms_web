import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API_BASE_URL } from '../http/api-base-url';
import { ApiError } from '../http/api-error';
import { SKIP_AUTH } from './auth.api';
import { AuthSession } from './auth.session';
import { TokenStorage } from './token.storage';

/**
 * Adds the bearer token to API calls. On 401 (expired, or `permissions_changed`) it refreshes
 * once (single-flight, serialized across tabs) and retries the request once.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (req.context.get(SKIP_AUTH) || !req.url.startsWith(base)) return next(req);

  const tokens = inject(TokenStorage);
  const session = inject(AuthSession);
  const send = () => next(withBearer(req, tokens.token));

  return send().pipe(
    catchError((error: unknown) => {
      if (!(error instanceof ApiError)) return throwError(() => error);
      if (error.status === 401) {
        return from(session.refresh()).pipe(switchMap((ok) => (ok ? send() : throwError(() => error))));
      }
      if (error.code === 'Auth.PasswordChangeRequired') session.markPasswordChangeRequired();
      if (error.code === 'Auth.CsrfRejected') session.end('expired');
      return throwError(() => error);
    }),
  );
};

function withBearer(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}
