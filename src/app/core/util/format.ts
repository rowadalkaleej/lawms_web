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

/** "5 minutes ago" / "قبل ٥ دقائق"; "now" under a minute; the date after a week. */
export function formatRelative(value: string | Date | null | undefined, lang: Lang, now: number = Date.now()): string {
  if (!value) return '';
  const t = new Date(value).getTime();
  const seconds = Math.round((t - now) / 1000);
  const abs = Math.abs(seconds);
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' });
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86400) return rtf.format(Math.round(seconds / 86400), 'day');
  return formatDate(value, lang);
}

/** A duration in minutes as "45 minutes", "5 hours", "2 days" (rounded down). */
export function formatDuration(minutes: number, lang: Lang): string {
  const unit = (n: number, u: 'minute' | 'hour' | 'day') =>
    new Intl.NumberFormat(locale(lang), { style: 'unit', unit: u, unitDisplay: 'long' }).format(n);
  if (minutes < 60) return unit(Math.max(0, Math.floor(minutes)), 'minute');
  if (minutes < 1440) return unit(Math.floor(minutes / 60), 'hour');
  return unit(Math.floor(minutes / 1440), 'day');
}

/** "18 Dec" / "١٨ ديسمبر" (board cards, calendar headers); `opts` overrides the parts. */
export function formatShortDate(value: string | Date | null | undefined, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  if (!value) return '';
  return new Intl.DateTimeFormat(locale(lang), opts).format(typeof value === 'string' && value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value));
}

/** The Hijri (Umm al-Qura) date of a day, e.g. "24 جمادى الآخرة 1448" (calendar headers). */
export function formatHijri(value: string, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-islamic-umalqura' : 'en-GB-u-ca-islamic-umalqura', opts).format(new Date(`${value}T00:00:00`));
}

/** Keeps a reference, version or file name left to right inside a sentence that is built as plain text (markup uses the `ltr` class). */
export function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}
