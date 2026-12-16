import { DestroyRef, Signal, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { LoadLevel } from './kpi.models';
import { KpiApi } from './kpi.api';

export interface PersonLoad { level: LoadLevel; percent: number; }

/**
 * X9 (Q43): each person's current load for an assign picker, only for workload.view holders (others get an empty map and
 * see the normal picker). Reloads when the task or work item changes. Call in an injection context.
 */
export function candidateLoads(target: Signal<{ taskId?: string; workItemId?: string } | null>): Signal<Record<string, PersonLoad>> {
  const loads = signal<Record<string, PersonLoad>>({});
  if (!inject(AuthStore).has(P.workload.view)) return loads.asReadonly();
  const api = inject(KpiApi);
  let alive = true;
  inject(DestroyRef).onDestroy(() => (alive = false));
  let run = 0;
  effect(() => {
    const t = target();
    const mine = ++run;
    void firstValueFrom(api.candidates(t ?? {}))
      .then((list) => {
        if (!alive || mine !== run) return;
        loads.set(Object.fromEntries(list.map((c) => [c.person.user.id, { level: c.loadLevel, percent: c.loadPercent }])));
      })
      .catch(() => { if (alive && mine === run) loads.set({}); });
  });
  return loads.asReadonly();
}
