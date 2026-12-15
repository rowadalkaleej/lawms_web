import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { safeLink } from '../../core/notifications/notification-links';
import { NotificationsApi } from '../../core/notifications/notifications.api';
import { NotificationItem, PendingAction } from '../../core/notifications/notifications.models';
import { NotificationsStore } from '../../core/notifications/notifications.store';
import { IconComponent } from '../../core/ui/icon.component';
import { formatDate, formatDateTime, formatDuration } from '../../core/util/format';
import { Viewport } from '../../layout/viewport';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { ActionListComponent } from './shared/action-list.component';
import { NotificationRowComponent } from './shared/notification-row.component';

export type NotificationsTab = 'actions' | 'all' | 'unread';
const PAGE_SIZE = 20;
const CATEGORIES = ['account_security', 'access', 'availability', 'audit', 'action_required'] as const;

/**
 * /notifications (06-frontend §3.2, 09 §9). Desktop: one list with category chips (design A).
 * Phone: tabs with "waiting for your action" cards first (design C). Foldables and tablets: list and details
 * side by side, one on each half of the screen (design B).
 */
@Component({
  selector: 'lawms-notifications-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, TranslatePipe, IconComponent, AvatarComponent, NotificationRowComponent, ActionListComponent],
  templateUrl: './notifications-page.component.html',
  styleUrl: './notifications-page.component.scss',
})
export class NotificationsPageComponent {
  protected readonly store = inject(NotificationsStore);
  private readonly api = inject(NotificationsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly viewport = inject(Viewport);
  protected readonly categories = CATEGORIES;

  private readonly tabParam = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('tab'))), { initialValue: null });
  protected readonly tab = computed<NotificationsTab>(() => {
    const t = this.tabParam();
    if (t === 'actions' || t === 'all' || t === 'unread') return t;
    return this.store.actions().length ? 'actions' : 'all';
  });
  protected readonly category = signal<string | null>(null);
  protected readonly items = signal<NotificationItem[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  /** Foldable / tablet two-pane view: what the details pane shows. */
  protected readonly selected = signal<{ kind: 'action'; item: PendingAction } | { kind: 'notification'; item: NotificationItem } | null>(null);
  protected readonly split = computed(() => this.viewport.rail());
  protected readonly hasMore = computed(() => this.items().length < this.total());
  protected readonly escalated = this.store.escalated;
  private loadedKey = '';

  constructor() {
    // Reload the list when the tab or the category changes.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(() => queueMicrotask(() => void this.reloadIfNeeded()));
    this.store.created$.pipe(takeUntilDestroyed()).subscribe((n) => {
      if (this.tab() === 'actions' || (this.category() && this.category() !== n.category)) return;
      this.items.update((l) => [n, ...l.filter((x) => x.id !== n.id)]);
      this.total.update((t) => t + 1);
    });
    this.store.read$.pipe(takeUntilDestroyed()).subscribe((ids) => {
      const set = ids ? new Set(ids) : null;
      this.items.update((l) => l.map((n) => (!set || set.has(n.id) ? { ...n, isRead: true } : n)));
    });
    void this.store.loadActions();
  }

  protected setTab(tab: NotificationsTab): void {
    this.selected.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab }, replaceUrl: true });
  }

  protected setCategory(c: string | null): void {
    this.category.set(c);
    this.selected.set(null);
    void this.load(true);
  }

  protected async loadMore(): Promise<void> {
    this.page.update((p) => p + 1);
    await this.load(false);
  }

  protected open(n: NotificationItem): void {
    if (this.split()) {
      this.selected.set({ kind: 'notification', item: n });
      if (!n.isRead) void this.toggleRead(n);
      return;
    }
    this.patch(n.id, { isRead: true });
    void this.store.open(n);
  }

  protected selectAction(a: PendingAction): void {
    this.selected.set({ kind: 'action', item: a });
  }

  /** "Open" in the details pane. */
  protected follow(link: string | null): void {
    const l = safeLink(link);
    if (l) void this.router.navigateByUrl(l);
  }

  protected async toggleRead(n: NotificationItem): Promise<void> {
    const read = !n.isRead;
    this.patch(n.id, { isRead: read });
    try {
      await this.store.markRead(n, read);
      if (this.tab() === 'unread' && read) this.drop(n.id);
    } catch (e) {
      this.patch(n.id, { isRead: !read });
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected async remove(n: NotificationItem): Promise<void> {
    try {
      await this.store.remove(n);
      this.drop(n.id);
      if (this.selected()?.item.id === n.id) this.selected.set(null);
      this.snack.open(this.language.t('notifications.deleted'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected async markAll(): Promise<void> {
    try {
      await this.store.markAllRead();
      this.items.update((l) => l.map((n) => ({ ...n, isRead: true })));
      if (this.tab() === 'unread') { this.items.set([]); this.total.set(0); }
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected selectedNotification(): NotificationItem | null {
    const s = this.selected();
    return s?.kind === 'notification' ? s.item : null;
  }
  protected selectedAction(): PendingAction | null {
    const s = this.selected();
    return s?.kind === 'action' ? s.item : null;
  }
  protected name(a: { fullNameAr: string; fullNameEn: string }): string { return this.language.pick(a.fullNameAr, a.fullNameEn); }
  protected waiting(a: PendingAction): string { return formatDuration(a.waitingMinutes, this.language.lang()); }
  protected date(d: string | null): string { return formatDate(d, this.language.lang()); }
  protected dateTime(d: string | null): string { return formatDateTime(d, this.language.lang()); }

  private async reloadIfNeeded(): Promise<void> {
    const key = `${this.tab()}|${this.category()}`;
    if (key === this.loadedKey || this.tab() === 'actions') return;
    await this.load(true);
  }

  private async load(reset: boolean): Promise<void> {
    if (this.tab() === 'actions') return;
    if (reset) this.page.set(1);
    this.loadedKey = `${this.tab()}|${this.category()}`;
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.list({ unreadOnly: this.tab() === 'unread', category: this.category(), page: this.page(), pageSize: PAGE_SIZE }));
      this.items.update((l) => (reset ? r.items : [...l, ...r.items.filter((n) => !l.some((x) => x.id === n.id))]));
      this.total.set(r.totalCount);
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }

  private patch(id: string, patch: Partial<NotificationItem>): void {
    this.items.update((l) => l.map((n) => (n.id === id ? { ...n, ...patch } : n)));
    const s = this.selected();
    if (s?.kind === 'notification' && s.item.id === id) this.selected.set({ kind: 'notification', item: { ...s.item, ...patch } });
  }

  private drop(id: string): void {
    this.items.update((l) => l.filter((n) => n.id !== id));
    this.total.update((t) => Math.max(0, t - 1));
  }
}
