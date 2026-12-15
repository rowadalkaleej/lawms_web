import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { LookupsStore } from '../../../core/lookups/lookups.store';
import { WorkItemsApi } from './work-items.api';
import { WorkItemMeta } from './work-item.models';

export const CATEGORY_LIST = 'work_item_categories';

/** Shared work item state: the meta answer (loaded once) and a "something changed" signal for open lists. */
@Injectable({ providedIn: 'root' })
export class WorkItemsStore {
  private readonly api = inject(WorkItemsApi);
  private readonly lookups = inject(LookupsStore);
  private readonly _meta = signal<WorkItemMeta | null>(null);
  private loading: Promise<WorkItemMeta> | null = null;
  readonly meta = this._meta.asReadonly();
  /** Emits after any change made from this browser tab, so the list and counts reload (no realtime in this feature). */
  readonly changed$ = new Subject<string | null>();

  ensureMeta(): Promise<WorkItemMeta> {
    const m = this._meta();
    if (m) return Promise.resolve(m);
    this.loading ??= firstValueFrom(this.api.meta())
      .then((r) => { this._meta.set(r); return r; })
      .finally(() => (this.loading = null));
    void this.lookups.ensure().catch(() => undefined);
    return this.loading;
  }

  categories() { return this.lookups.items(CATEGORY_LIST); }

  notifyChanged(reference: string | null = null): void { this.changed$.next(reference); }
}
