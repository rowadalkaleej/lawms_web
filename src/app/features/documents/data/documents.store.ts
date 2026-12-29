import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { DocumentMeta } from './document.models';
import { DocumentsApi } from './documents.api';

/**
 * Shared document state: meta (categories, file limits, flags) loaded once, and "something changed" for open lists and record sections.
 * `meta` needs `documents.read`: someone who is only assigned to a document gets 403 and the screens work without it.
 */
@Injectable({ providedIn: 'root' })
export class DocumentsStore {
  private readonly api = inject(DocumentsApi);
  private readonly _meta = signal<DocumentMeta | null>(null);
  private loading: Promise<DocumentMeta> | null = null;
  readonly meta = this._meta.asReadonly();
  readonly changed$ = new Subject<string | null>();

  ensureMeta(force = false): Promise<DocumentMeta> {
    const m = this._meta();
    if (m && !force) return Promise.resolve(m);
    this.loading ??= firstValueFrom(this.api.meta()).then((r) => { this._meta.set(r); return r; }).finally(() => (this.loading = null));
    return this.loading;
  }

  notifyChanged(reference: string | null = null): void { this.changed$.next(reference); }
}
