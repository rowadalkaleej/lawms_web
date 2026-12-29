import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { PendingAction } from '../../../core/notifications/notifications.models';
import { safeLink } from '../../../core/notifications/notification-links';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatRelative } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { CHIPS, personName } from '../../work-items/shared/chips';
import { InboxApi, RoutingActionRoute } from '../data/inbox.api';
import { InboxCountsService } from '../data/inbox-counts.service';
import { defaultTab, inboxFilterCount, inboxParamsFromQuery, inboxQueryFromParams, tabCount } from '../data/inbox-query';
import { InboxQuery, InboxRow, PAGE_TABS, PURPOSES, PageTab, PagedResult, RoutingAction, RoutingPurpose, SUBJECT_KINDS, SentRow } from '../data/inbox.models';
import { RoutingDetailComponent } from '../routing-detail/routing-detail.component';
import { ROUTING_CHIPS } from '../shared/routing-chips';

/** The one quick button on a row; the rest are in the detail. */
const QUICK: readonly RoutingAction[] = ['acknowledge', 'start', 'mark_read'];
const QUICK_ROUTE: Record<string, RoutingActionRoute> = { acknowledge: 'acknowledge', start: 'start', mark_read: 'mark-read' };

/**
 * Inbox (06-frontend §3, built in the task screens' style: tabs with counts, search and filters, table on desktop, cards on
 * phones). A routing opens in the side panel; its full page is /inbox/:reference.
 */
@Component({
  selector: 'lawms-inbox-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatMenuModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent,
    AvatarComponent, ...CHIPS, ...ROUTING_CHIPS],
  templateUrl: './inbox-page.component.html',
  styleUrl: './inbox-page.component.scss',
})
export class InboxPageComponent {
  private readonly api = inject(InboxApi);
  protected readonly countsService = inject(InboxCountsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snack = inject(MatSnackBar);
  protected readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly TABS = PAGE_TABS;
  protected readonly PURPOSES = PURPOSES;
  protected readonly KINDS = SUBJECT_KINDS;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} });
  protected readonly query = computed(() => inboxQueryFromParams(this.params()));
  protected readonly filters = computed(() => inboxFilterCount(this.query()));
  protected readonly counts = this.countsService.counts;
  protected readonly rows = signal<PagedResult<InboxRow> | null>(null);
  protected readonly sent = signal<PagedResult<SentRow> | null>(null);
  protected readonly reviews = signal<PendingAction[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly total = computed(() => {
    const t = this.query().tab;
    return t === 'sent' ? (this.sent()?.totalCount ?? 0) : t === 'reviews' ? (this.reviews()?.length ?? 0) : (this.rows()?.totalCount ?? 0);
  });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;
  private pickedDefault = false;
  private loadedTab: PageTab | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    effect(() => {
      const q = this.query();
      untracked(() => { this.searchText.set(q.q ?? ''); void this.load(q); });
    });
    // No tab in the URL: once counts arrive, open the first non-empty of Pending / For information / Reviews.
    effect(() => {
      const c = this.counts();
      const q = this.query();
      if (!c || q.tabGiven || this.pickedDefault) return;
      this.pickedDefault = true;
      const tab = defaultTab(c);
      if (tab !== q.tab) untracked(() => this.navigate({ ...q, tab, page: 1 }, true));
    });
    this.countsService.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    void this.countsService.refresh();
  }

  protected count(t: PageTab): number | null { return tabCount(this.counts(), t); }
  protected setTab(tab: PageTab): void { this.navigate({ ...this.query(), tab, page: 1, sort: undefined }); }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }
  protected setFilter<K extends keyof InboxQuery>(key: K, value: InboxQuery[K]): void { this.navigate({ ...this.query(), [key]: value, page: 1 }); }
  /** Several purposes in the received tabs; one in Sent (the API filters it by one). */
  protected onPurpose(value: RoutingPurpose[] | RoutingPurpose | null): void {
    const list = Array.isArray(value) ? value : value ? [value] : [];
    this.setFilter('purpose', list.length ? list : undefined);
  }
  protected clearFilters(): void { const q = this.query(); this.navigate({ tab: q.tab, q: q.q, page: 1, pageSize: q.pageSize, sort: q.sort }); }
  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }
  protected name(u: { fullNameAr: string; fullNameEn: string } | null | undefined): string { return personName(this.language, u as never); }
  protected ago(d: string): string { return formatRelative(d, this.language.lang()); }
  protected quick(r: InboxRow): RoutingAction | null { return QUICK.find((a) => r.allowedActions.includes(a)) ?? null; }
  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }
  protected unread(r: InboxRow): boolean { return r.direction === 'in' && r.status === 'received' && r.requiresAck && !r.acknowledgedAt; }

  protected openFromLink(e: MouseEvent, reference: string): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(reference);
  }

  protected open(reference: string): void {
    this.panel.open({ component: RoutingDetailComponent, inputs: { reference, inPanel: true }, title: 'inbox.detail.panelTitle', fullPageUrl: ['/inbox', reference] });
  }

  /** The record link opens the page of the record instead of the routing; for a document sent to read, that is reading it. */
  protected openRecord(e: MouseEvent, link: string, row?: InboxRow): void {
    e.preventDefault();
    e.stopPropagation();
    const safe = safeLink(link);
    if (!safe) return;
    void this.router.navigateByUrl(safe);
    if (row && this.readWithDocument(row)) void this.read(row);
  }

  /** `mark_read` is offered to the recipient of an unread information routing only. */
  private readWithDocument(r: InboxRow): boolean {
    return r.subject.kind === 'document' && !r.requiresAck && r.allowedActions.includes('mark_read');
  }

  /** Loading a routing is what marks it as read on the server (Q18), the same as opening its row. */
  private async read(r: InboxRow): Promise<void> {
    try {
      await firstValueFrom(this.api.get(r.reference));
      void this.countsService.refresh();
      this.countsService.changed$.next();
    } catch { /* the document is open; the send stays unread in the inbox */ }
  }

  protected openReview(a: PendingAction): void {
    const safe = safeLink(a.link);
    if (safe) void this.router.navigateByUrl(safe);
  }

  protected async act(r: InboxRow, a: RoutingAction): Promise<void> {
    this.busyId.set(r.id);
    try {
      await firstValueFrom(this.api.act(r.id, QUICK_ROUTE[a], r.version));
      await this.load(this.query());
      void this.countsService.refresh();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
      if (e instanceof ApiError && e.code === 'Routing.Concurrency') void this.load(this.query());
    } finally {
      this.busyId.set(null);
    }
  }

  private navigate(q: InboxQuery, replace = false): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: inboxParamsFromQuery(q), replaceUrl: replace });
  }

  private async load(q: InboxQuery): Promise<void> {
    const id = ++this.requestId;
    if (q.tab !== this.loadedTab) { this.rows.set(null); this.sent.set(null); this.reviews.set(null); this.loadedTab = q.tab; }
    this.loading.set(true);
    this.error.set('');
    try {
      if (q.tab === 'sent') {
        const r = await firstValueFrom(this.api.sent({ purpose: q.purpose?.[0], kind: q.kind, q: q.q, page: q.page, pageSize: q.pageSize }));
        if (id === this.requestId) this.sent.set(r);
      } else if (q.tab === 'reviews') {
        const meta = await firstValueFrom(this.api.meta());
        const r = await firstValueFrom(this.api.reviews(meta.reviewKinds));
        if (id === this.requestId) this.reviews.set(r);
      } else {
        const r = await firstValueFrom(this.api.list(q));
        if (id === this.requestId) this.rows.set(r);
      }
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
