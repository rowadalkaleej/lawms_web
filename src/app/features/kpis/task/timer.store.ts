import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { KpiApi } from '../data/kpi.api';
import { RunningTimer, TimeEntry } from '../data/kpi.models';

/** My running timer (X12): one at a time, shown in the floating card (row 13 B) and on the task. */
@Injectable({ providedIn: 'root' })
export class TimerStore {
  private readonly api = inject(KpiApi);
  private readonly auth = inject(AuthStore);
  private readonly _running = signal<RunningTimer | null>(null);
  readonly running = this._running.asReadonly();
  /** Bumped after any start, stop or entry change, so open time lists reload. */
  readonly version = signal(0);

  async refresh(): Promise<void> {
    if (!this.auth.has(P.tasks.read)) { this._running.set(null); return; }
    try { this._running.set(await firstValueFrom(this.api.myTimer())); } catch { /* keep what we had */ }
  }

  async start(taskId: string): Promise<TimeEntry> {
    const e = await firstValueFrom(this.api.startTimer(taskId));
    await this.refresh();
    this.version.update((v) => v + 1);
    return e;
  }

  async stop(taskId: string): Promise<TimeEntry> {
    const e = await firstValueFrom(this.api.stopTimer(taskId));
    this._running.set(null);
    this.version.update((v) => v + 1);
    return e;
  }

  changed(): void { this.version.update((v) => v + 1); }
}

/** "01:02:03" from a start time. */
export function elapsed(startedAtUtc: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(startedAtUtc).getTime()) / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
