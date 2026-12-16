import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { makeUser } from '../../../testing/fixtures';
import { candidateLoads } from './candidate-loads';
import { KpiApi } from './kpi.api';
import { AssignCandidate } from './kpi.models';

const candidate = (id: string, level: 'light' | 'high', percent: number) =>
  ({ person: { user: { id } }, loadLevel: level, loadPercent: percent, onItem: true }) as unknown as AssignCandidate;

describe('candidateLoads (X9)', () => {
  let calls: { taskId?: string; workItemId?: string }[];

  beforeEach(() => {
    calls = [];
    TestBed.configureTestingModule({
      providers: [{ provide: KpiApi, useValue: { candidates: (q: { taskId?: string }) => { calls.push(q); return of([candidate('a', 'light', 20), candidate('b', 'high', 130)]); } } }],
    });
  });

  it('stays empty and calls nothing without workload.view', async () => {
    TestBed.inject(AuthStore).setUser(makeUser(['tasks.read']));
    const loads = runInInjectionContext(TestBed.inject(Injector), () => candidateLoads(signal({ taskId: 't1' })));
    TestBed.tick();
    await Promise.resolve();
    expect(loads()).toEqual({});
    expect(calls).toEqual([]);
  });

  it('maps each person to their load for workload.view holders and reloads on change', async () => {
    TestBed.inject(AuthStore).setUser(makeUser(['tasks.read', 'workload.view']));
    const target = signal<{ workItemId?: string }>({});
    const loads = runInInjectionContext(TestBed.inject(Injector), () => candidateLoads(target));
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    expect(loads()).toEqual({ a: { level: 'light', percent: 20 }, b: { level: 'high', percent: 130 } });
    target.set({ workItemId: 'w1' });
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    expect(calls).toEqual([{}, { workItemId: 'w1' }]);
  });
});
