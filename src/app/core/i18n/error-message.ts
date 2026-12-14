import { ApiError } from '../http/api-error';
import { LanguageService } from './language.service';

/** The translated message for an API error code, with lockout / retry times filled in. */
export function errorMessage(language: LanguageService, error: unknown): string {
  if (!(error instanceof ApiError)) return language.t('errors.General.Unknown');
  const key = `errors.${error.code}`;
  if (error.code === 'Auth.LockedOut' && error.lockoutEnd) {
    const minutes = Math.max(1, Math.ceil((error.lockoutEnd.getTime() - Date.now()) / 60000));
    return language.t('errors.Auth.LockedOutFor', { minutes });
  }
  if (error.code === 'Auth.TooManyAttempts' && error.retryAfterSeconds) {
    return language.t('errors.Auth.TooManyAttemptsFor', { seconds: error.retryAfterSeconds });
  }
  if (language.has(key)) return language.t(key);
  const first = Object.values(error.errors)[0]?.[0];
  return first ?? language.t('errors.General.Unknown');
}

/** Field messages from a 400 validation problem, keyed by lower-camel field name. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.status !== 400) return {};
  const out: Record<string, string> = {};
  for (const [field, messages] of Object.entries(error.errors)) {
    // FluentValidation names nested fields "Request.FirstNameEn"; the form only needs the last segment.
    const last = field.split('.').pop() ?? field;
    const key = last.charAt(0).toLowerCase() + last.slice(1);
    if (messages[0]) out[key] = messages[0];
  }
  return out;
}
