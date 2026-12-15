import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { NotificationsRealtime } from '../../../core/notifications/notifications.realtime';
import { InboxApi } from './inbox.api';
import { InboxCounts } from './inbox.models';

export const COUNTS_POLL_MS = 60_000;

/**
 * Inbox tab counts and the nav badge (07 W2, W3): loaded on sign-in, on window focus, every minute and when an
 * `inbox.*` notification or an actions change arrives on the live channel. `changed$` tells open inbox pages to reload.
 */
@Injectable({ providedIn: 'root' })
export class InboxCountsService {
  private readonly api = inject(InboxApi);
  private readonly auth = inject(AuthStore);
  private readonly realtime = inject(NotificationsRealtime);
  readonly counts = signal<InboxCounts | null>(null);
  readonly changed$ = new Subject<void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private generation = 0;

  constructor() {
    this.realtime.created$.subscribe(({ notification }) => {
      if (notification.type.startsWith('inbox.')) { void this.refresh(); this.changed$.next(); }
    });
    this.realtime.actions$.subscribe(() => void this.refresh());
    effect(() => {
      const on = this.auth.isAuthenticated() && this.auth.has(P.inbox.read);
      untracked(() => (on ? this.start() : this.stop()));
    });
  }

  /** The number on the Inbox entry of the sidebar, rail and phone tab bar. */
  badge(key: string | undefined): number {
    return key === 'inbox' ? (this.counts()?.badge ?? 0) : 0;
  }

  async refresh(): Promise<void> {
    if (!this.timer) return;
    const g = this.generation;
    try {
      const c = await firstValueFrom(this.api.counts());
      if (g === this.generation) this.counts.set(c);
    } catch { /* keep the last counts */ }
  }

  private readonly onFocus = (): void => void this.refresh();

  private start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => document.visibilityState === 'visible' && void this.refresh(), COUNTS_POLL_MS);
    window.addEventListener('focus', this.onFocus);
    void this.refresh();
  }

  private stop(): void {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    window.removeEventListener('focus', this.onFocus);
    this.counts.set(null);
  }
}
