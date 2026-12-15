import { Lang } from '../../../core/i18n/language.service';

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB');

/** 1.2 MB / ١٫٢ م.ب style sizes. */
export function formatBytes(bytes: number, lang: Lang): string {
  const units: ['byte', 'kilobyte', 'megabyte', 'gigabyte'] = ['byte', 'kilobyte', 'megabyte', 'gigabyte'];
  let value = Math.max(0, bytes);
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return new Intl.NumberFormat(locale(lang), { style: 'unit', unit: units[i], unitDisplay: 'short', maximumFractionDigits: i === 0 ? 0 : 1 }).format(value);
}

/** The short tag shown in the file type tile. */
export function kindTag(kind: string, name: string): string {
  switch (kind) {
    case 'pdf': return 'PDF';
    case 'word': return 'DOC';
    case 'excel': return 'XLS';
    case 'powerpoint': return 'PPT';
    case 'markdown': return 'MD';
    case 'csv': return 'CSV';
    case 'text': return 'TXT';
    case 'image': return (name.split('.').pop() ?? 'IMG').toUpperCase().slice(0, 4);
    default: return (name.split('.').pop() ?? '').toUpperCase().slice(0, 4);
  }
}

export interface PreCheck { ok: boolean; code?: 'type' | 'size' | 'empty' | 'count' | 'quota'; }

/**
 * Fast client-side checks before sending (09 §11). The server stays the authority: it checks the content,
 * not the name.
 */
export function preCheck(file: File, allowedExtensions: readonly string[], maxFileBytes: number): PreCheck {
  const ext = `.${(file.name.split('.').pop() ?? '').toLowerCase()}`;
  if (!file.name.includes('.') || !allowedExtensions.map((e) => e.toLowerCase()).includes(ext)) return { ok: false, code: 'type' };
  if (file.size === 0) return { ok: false, code: 'empty' };
  if (file.size > maxFileBytes) return { ok: false, code: 'size' };
  return { ok: true };
}

/** Text kinds are shown in the browser from the downloaded text (Markdown sanitized), 09 §6. */
const TEXT_PREVIEW = ['markdown', 'text', 'csv'];

/** The server says which files it serves inline (PDF, images); text kinds can be read from the download. */
export function canPreview(f: { kind: string; canPreview: boolean; canDownload: boolean; removedAt?: string | null }): boolean {
  return !f.removedAt && (f.canPreview || (f.canDownload && TEXT_PREVIEW.includes(f.kind)));
}
