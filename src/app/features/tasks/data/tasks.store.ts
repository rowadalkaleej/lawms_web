import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { TasksApi } from './tasks.api';
import { TaskMeta } from './task.models';

/** Shared task state: meta (types, flags, today) loaded once, and "something changed" for open lists, boards and calendars. */
@Injectable({ providedIn: 'root' })
export class TasksStore {
  private readonly api = inject(TasksApi);
  private readonly _meta = signal<TaskMeta | null>(null);
  private loading: Promise<TaskMeta> | null = null;
  readonly meta = this._meta.asReadonly();
  readonly changed$ = new Subject<string | null>();

  ensureMeta(): Promise<TaskMeta> {
    const m = this._meta();
    if (m) return Promise.resolve(m);
    this.loading ??= firstValueFrom(this.api.meta()).then((r) => { this._meta.set(r); return r; }).finally(() => (this.loading = null));
    return this.loading;
  }

  notifyChanged(reference: string | null = null): void { this.changed$.next(reference); }
}
