import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import ar from './ar.json';
import en from './en.json';

export type Lang = 'ar' | 'en';
type Dict = Record<string, unknown>;
const DICTS: Record<Lang, Dict> = { ar, en };
/** UI language only; nothing auth-related is ever stored in the browser (R5). */
const STORAGE_KEY = 'lawms.lang';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly _lang = signal<Lang>(this.initial());
  readonly lang = this._lang.asReadonly();
  readonly dir = computed(() => (this._lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly isRtl = computed(() => this._lang() === 'ar');

  constructor() {
    this.apply(this._lang());
  }

  set(lang: Lang): void {
    this._lang.set(lang);
    this.apply(lang);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage blocked: keep the choice for this tab only */
    }
  }

  toggle(): void {
    this.set(this._lang() === 'ar' ? 'en' : 'ar');
  }

  /** Translates a dotted key; `{name}` placeholders are filled from params. Missing keys return the key. */
  t(key: string, params?: Record<string, string | number>): string {
    const value = lookup(DICTS[this._lang()], key) ?? lookup(DICTS.ar, key);
    if (typeof value !== 'string') return key;
    return params ? value.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? '')) : value;
  }

  has(key: string): boolean {
    return typeof lookup(DICTS[this._lang()], key) === 'string';
  }

  /** Picks the Arabic or English variant of a bilingual API field. */
  pick(ar: string | null | undefined, en: string | null | undefined): string {
    return (this._lang() === 'ar' ? ar || en : en || ar) ?? '';
  }

  private initial(): Lang {
    try {
      const saved = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {
      /* ignore */
    }
    return 'ar';
  }

  private apply(lang: Lang): void {
    const html = this.document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}

function lookup(dict: Dict, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Dict)[part] : undefined), dict);
}
