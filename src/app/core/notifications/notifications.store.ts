import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, filter, firstValueFrom } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { LanguageService } from '../i18n/language.service';
import { NotificationsApi } from './notifications.api';
import { NotificationItem, PendingAction } from './notifications.models';
import { NotificationsRealtime } from './notifications.realtime';
import { pathOf, safeLink } from './notification-links';

/** How many of the newest notifications the bell keeps. */
export const LATEST_SIZE = 10;
/** Polling while the live channel is down (06-frontend §1). */
export const POLL_MS = 60_000;

/**
 * The signed-in user's notifications as signals: unread count, the latest few, open actions.
 * Starts on sign-in and stops on sign-out. Live updates come from the hub; while it is disconnected the
 * counts are polled every minute.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly api = inject(NotificationsApi);
  private readonly realtime = inject(NotificationsRealtime);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly language = inject(LanguageService);

  readonly unread = signal(0);
  readonly actionCount = signal(0);
  readonly latest = signal<NotificationItem[]>([]);
  readonly actions = signal<PendingAction[]>([]);
  readonly connected = this.realtime.connected;
  /** Text for the polite live region ("New notification: …"). */
  readonly announcement = signal('');
  /** Pulses once when a notification arrives while the bell is closed. */
  readonly pulse = signal(0);
  readonly escalated = computed(() => this.actions().filter((a) => a.escalated));
  /** A new notification (live), for open lists to show at the top. */
  readonly created$ = new Subject<NotificationItem>();
  /** Some or all notifications were read elsewhere (null = all). */
  readonly read$ = new Subject<string[] | null>();
  readonly preferencesChanged$ = this.realtime.preferences$;

  private started = false;
  /** Bumped on sign-out, so an answer that was still on its way cannot bring the last user's items back. */
  private generation = 0;
  private poll: ReturnType<typeof setInterval> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const subs = [
      this.realtime.created$.subscribe(({ notification, unreadCount }) => this.onCreated(notification, unreadCount)),
      this.realtime.read$.subscribe(({ ids, unreadCount }) => this.onRead(ids, unreadCount)),
      this.realtime.actions$.subscribe(({ openCount }) => {
        this.actionCount.set(openCount);
        void this.loadActions();
      }),
      this.realtime.reconnected$.subscribe(() => void this.reload()),
      // Opening the record a notification is about marks it read (A10).
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => this.onNavigated(e.urlAfterRedirects)),
    ];
    destroyRef.onDestroy(() => subs.forEach((s) => s.unsubscribe()));
    effect(() => {
      const signedIn = this.auth.isAuthenticated();
      untracked(() => (signedIn ? this.start() : this.stop()));
    });
    effect(() => {
      const live = this.connected();
      untracked(() => this.setPolling(this.started && !live));
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    void this.reload();
    void this.realtime.start();
    this.setPolling(!this.connected());
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.generation++;
    this.setPolling(false);
    void this.realtime.stop();
    this.unread.set(0);
    this.actionCount.set(0);
    this.latest.set([]);
    this.actions.set([]);
  }

  async reload(): Promise<void> {
    await Promise.all([this.loadCount(), this.loadLatest(), this.loadActions()]);
  }

  async loadCount(): Promise<void> {
    try {
      const gen = this.generation;
      const c = await firstValueFrom(this.api.unreadCount());
      if (gen !== this.generation) return;
      this.unread.set(c.count);
      this.actionCount.set(c.actionCount);
    } catch { /* keep the last numbers */ }
  }

  async loadLatest(): Promise<void> {
    try {
      const gen = this.generation;
      const page = await firstValueFrom(this.api.list({ pageSize: LATEST_SIZE }));
      if (gen === this.generation) this.latest.set(page.items);
    } catch { /* keep */ }
  }

  async loadActions(): Promise<void> {
    try {
      const gen = this.generation;
      const a = await firstValueFrom(this.api.actions());
      if (gen !== this.generation) return;
      this.actions.set(a);
      this.actionCount.set(a.length);
    } catch { /* keep */ }
  }

  /** Marks one read (optimistic) — used when it is clicked. */
  async markRead(item: NotificationItem, read = true): Promise<void> {
    if (item.isRead === read) return;
    this.patch([item.id], read);
    this.unread.update((n) => Math.max(0, n + (read ? -1 : 1)));
    try {
      await firstValueFrom(this.api.markRead(item.id, read));
    } catch (e) {
      this.patch([item.id], !read);
      this.unread.update((n) => Math.max(0, n + (read ? 1 : -1)));
      throw e;
    }
  }

  async markAllRead(): Promise<void> {
    const before = this.latest();
    const count = this.unread();
    this.latest.set(before.map((n) => ({ ...n, isRead: true })));
    this.unread.set(0);
    try {
      await firstValueFrom(this.api.readAll());
      this.read$.next(null);
    } catch (e) {
      this.latest.set(before);
      this.unread.set(count);
      throw e;
    }
  }

  async remove(item: NotificationItem): Promise<void> {
    await firstValueFrom(this.api.delete(item.id));
    this.latest.update((l) => l.filter((n) => n.id !== item.id));
    if (!item.isRead) this.unread.update((n) => Math.max(0, n - 1));
  }

  /** Click on a notification: mark it read and open what it is about (in-app links only). */
  async open(item: NotificationItem): Promise<void> {
    const link = safeLink(item.link);
    this.markRead(item).catch(() => undefined);
    if (link) await this.router.navigateByUrl(link);
  }

  private onCreated(item: NotificationItem, unreadCount: number): void {
    this.latest.update((l) => [item, ...l.filter((n) => n.id !== item.id)].slice(0, LATEST_SIZE));
    this.unread.set(unreadCount);
    this.created$.next(item);
    this.pulse.update((n) => n + 1);
    this.announcement.set(this.language.t('notifications.liveNew', { title: item.title }));
    if (item.isHighPriority) {
      const link = safeLink(item.link);
      const ref = this.snack.open(item.title, link ? this.language.t('notifications.open') : undefined, { duration: 8000 });
      if (link) ref.onAction().subscribe(() => void this.open(item));
    }
  }

  private onRead(ids: string[] | null, unreadCount: number): void {
    if (ids === null) this.latest.update((l) => l.map((n) => ({ ...n, isRead: true })));
    else this.patch(ids, true);
    this.unread.set(unreadCount);
    this.read$.next(ids);
  }

  /** Marks the notifications of a record read when it is opened without navigating (side panel, two panes). */
  readFor(path: string): void {
    this.onNavigated(path);
  }

  private onNavigated(url: string): void {
    if (!this.started || this.unread() === 0) return;
    const path = pathOf(url);
    if (!this.latest().some((n) => !n.isRead && n.link && pathOf(n.link) === path)) return;
    firstValueFrom(this.api.readByLink(path))
      .then(() => this.loadCount())
      .catch(() => undefined);
    this.latest.update((l) => l.map((n) => (n.link && pathOf(n.link) === path ? { ...n, isRead: true } : n)));
  }

  private patch(ids: readonly string[], read: boolean): void {
    const set = new Set(ids);
    this.latest.update((l) => l.map((n) => (set.has(n.id) ? { ...n, isRead: read } : n)));
  }

  private setPolling(on: boolean): void {
    if (on && !this.poll) {
      this.poll = setInterval(() => void Promise.all([this.loadCount(), this.loadLatest(), this.loadActions()]), POLL_MS);
    } else if (!on && this.poll) {
      clearInterval(this.poll);
      this.poll = null;
    }
  }
}
