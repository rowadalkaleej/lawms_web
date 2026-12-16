import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type Lang = 'ar' | 'en';
type Dict = Record<string, unknown>;

/**
 * Each language is its own lazy chunk (owner decision 2026-12-16, keeps the initial bundle small): only the active
 * language is downloaded at start; the other one when the user switches.
 */
const LOADERS: Record<Lang, () => Promise<Dict>> = {
  ar: () => import('./ar.json').then((m) => m.default as Dict),
  en: () => import('./en.json').then((m) => m.default as Dict),
};
const LOADED: Partial<Record<Lang, Dict>> = {};

/** Makes a dictionary available without loading it (unit tests). */
export function registerDictionary(lang: Lang, dict: Dict): void {
  LOADED[lang] = dict;
}
/** UI language only; nothing auth-related is ever stored in the browser (R5). */
const STORAGE_KEY = 'lawms.lang';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly _lang = signal<Lang>(this.initial());
  private readonly dicts = signal<Partial<Record<Lang, Dict>>>({ ...LOADED });
  private readonly pending = new Map<Lang, Promise<void>>();
  readonly lang = this._lang.asReadonly();
  readonly dir = computed(() => (this._lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly isRtl = computed(() => this._lang() === 'ar');

  constructor() {
    this.apply(this._lang());
  }

  /** Loads the starting language (app initializer), so the first screen never shows raw keys. */
  ready(): Promise<void> {
    return this.load(this._lang());
  }

  /** Switches language once its texts are loaded (instantly when they already are). */
  set(lang: Lang): void {
    if (this.dicts()[lang]) this.switchTo(lang);
    else void this.load(lang).then(() => this.switchTo(lang), () => undefined);
  }

  private load(lang: Lang): Promise<void> {
    if (this.dicts()[lang]) return Promise.resolve();
    let p = this.pending.get(lang);
    if (!p) {
      p = LOADERS[lang]().then((dict) => {
        LOADED[lang] = dict;
        this.dicts.update((d) => ({ ...d, [lang]: dict }));
      });
      p.catch(() => this.pending.delete(lang));
      this.pending.set(lang, p);
    }
    return p;
  }

  private switchTo(lang: Lang): void {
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
    const dicts = this.dicts();
    const own = dicts[this._lang()];
    const value = (own ? lookup(own, key) : undefined) ?? (dicts.ar ? lookup(dicts.ar, key) : undefined);
    if (typeof value !== 'string') return key;
    return params ? value.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? '')) : value;
  }

  has(key: string): boolean {
    const own = this.dicts()[this._lang()];
    return !!own && typeof lookup(own, key) === 'string';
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
