import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { ApiError } from './api-error';

/**
 * Turns every failed HTTP call into an {@link ApiError} so pages and the auth interceptor
 * work with the API's error `code` instead of raw responses.
 * Registered after the auth interceptor (inner), so the auth interceptor sees typed errors.
 */
export const problemInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    catchError((error: unknown) =>
      throwError(() => (error instanceof HttpErrorResponse ? ApiError.from(error) : error)),
    ),
  );
