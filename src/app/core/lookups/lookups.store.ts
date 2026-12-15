import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../i18n/language.service';
import { LookupBundle, LookupItem, LookupsApi, SystemValue } from './lookups.api';

/**
 * Configuration lists for pickers and labels (06-frontend §4). Loaded once, revalidated with the ETag
 * (`refresh()`); the API answers 304 when nothing changed.
 */
@Injectable({ providedIn: 'root' })
export class LookupsStore {
  private readonly api = inject(LookupsApi);
  private readonly language = inject(LanguageService);
  private readonly _bundle = signal<LookupBundle | null>(null);
  private loading: Promise<void> | null = null;

  readonly bundle = this._bundle.asReadonly();
  readonly lists = computed(() => this._bundle()?.lists ?? {});
  readonly system = computed(() => this._bundle()?.system ?? {});

  /** Loads the bundle the first time; later calls reuse it. */
  ensure(): Promise<void> {
    if (this._bundle()) return Promise.resolve();
    return this.refresh();
  }

  /** Revalidates with the ETag; keeps the current bundle on 304 or on a network error. */
  refresh(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const res = await firstValueFrom(this.api.bundle(this._bundle()?.version));
        if (res.body) this._bundle.set(res.body);
      } catch (e) {
        if ((e as { status?: number }).status !== 304) throw e;
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  /** Active values of a list (pickers never offer inactive ones). */
  items(listKey: string): LookupItem[] { return this.lists()[listKey] ?? []; }

  /**
   * The label of a stored code. Inactive values are not in the bundle: the code is shown as is, so old records
   * still read (03-design §6).
   */
  label(listKey: string, code: string | null | undefined): string {
    if (!code) return '';
    const v: LookupItem | SystemValue | undefined = (this.lists()[listKey] ?? this.system()[listKey] ?? []).find((x) => x.code === code);
    return v ? this.language.pick(v.nameAr, v.nameEn) : code;
  }
}
