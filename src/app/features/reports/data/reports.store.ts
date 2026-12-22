import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { ReportsApi } from './reports.api';
import { ReportMeta } from './report.models';

/** Shared report state: meta (templates, flags, today) loaded once, and "something changed" for open lists. */
@Injectable({ providedIn: 'root' })
export class ReportsStore {
  private readonly api = inject(ReportsApi);
  private readonly _meta = signal<ReportMeta | null>(null);
  private loading: Promise<ReportMeta> | null = null;
  readonly meta = this._meta.asReadonly();
  readonly changed$ = new Subject<string | null>();

  ensureMeta(force = false): Promise<ReportMeta> {
    const m = this._meta();
    if (m && !force) return Promise.resolve(m);
    this.loading ??= firstValueFrom(this.api.meta()).then((r) => { this._meta.set(r); return r; }).finally(() => (this.loading = null));
    return this.loading;
  }

  notifyChanged(reference: string | null = null): void { this.changed$.next(reference); }
}
