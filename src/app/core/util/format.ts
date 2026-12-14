import { Lang } from '../i18n/language.service';

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB');

export function formatDateTime(value: string | Date | null | undefined, lang: Lang): string {
  if (!value) return '';
  return new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function formatDate(value: string | Date | null | undefined, lang: Lang): string {
  if (!value) return '';
  return new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium' }).format(new Date(value));
}
