import { ApiError } from '../http/api-error';
import { isolateLtr } from '../util/format';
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
  if (language.has(key)) return error.code.endsWith('.DeleteBlocked') ? `${language.t(key)}${blockedBy(language, error)}` : language.t(key);
  const first = Object.values(error.errors)[0]?.[0];
  return first ?? language.t('errors.General.Unknown');
}

/**
 * What stops a delete (feature 11, LH4): documents under legal hold by reference only, because the reader may not be allowed to see
 * their titles; or a code such as `has_letters`.
 */
function blockedBy(language: LanguageService, error: ApiError): string {
  const raw = error.extras['reasons'];
  const reasons = Array.isArray(raw) ? raw.filter((r): r is string => typeof r === 'string') : [];
  const held = reasons.filter((r) => /^DOC-\d/.test(r));
  const texts = reasons.map((r) => `errors.DeleteBlockedBy.${r}`).filter((k) => language.has(k)).map((k) => language.t(k));
  if (held.length) texts.unshift(language.t('errors.DeleteBlockedBy.held', { references: held.map(isolateLtr).join('، ') }));
  return texts.map((t) => ` ${t}`).join('');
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
