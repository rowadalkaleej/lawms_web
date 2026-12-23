import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { CorrespondenceApi } from './correspondence.api';
import { LetterMeta } from './correspondence.models';

/** Shared correspondence state: meta (labels, today, default reply date, flags) loaded once, and "something changed" for open lists. */
@Injectable({ providedIn: 'root' })
export class CorrespondenceStore {
  private readonly api = inject(CorrespondenceApi);
  private readonly _meta = signal<LetterMeta | null>(null);
  private loading: Promise<LetterMeta> | null = null;
  readonly meta = this._meta.asReadonly();
  readonly changed$ = new Subject<string | null>();

  ensureMeta(force = false): Promise<LetterMeta> {
    const m = this._meta();
    if (m && !force) return Promise.resolve(m);
    this.loading ??= firstValueFrom(this.api.meta()).then((r) => { this._meta.set(r); return r; }).finally(() => (this.loading = null));
    return this.loading;
  }

  notifyChanged(reference: string | null = null): void { this.changed$.next(reference); }
}
