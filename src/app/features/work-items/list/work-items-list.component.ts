import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatRelative } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { CreateWorkItemComponent } from '../create/create-work-item.component';
import { filterCount, paramsFromQuery, queryFromParams } from '../data/list-state';
import { WorkItemsApi } from '../data/work-items.api';
import { WorkItemsStore } from '../data/work-items.store';
import {
  LEVELS, PRIORITIES, PagedResult, PersonOption, STATUSES, TABS, WorkItemCounts, WorkItemListItem, WorkItemQuery, WorkItemSort, WorkItemTab,
} from '../data/work-item.models';
import { WorkItemDetailComponent } from '../detail/work-item-detail.component';
import { CHIPS } from '../shared/chips';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';

const COUNT_KEY: Record<WorkItemTab, keyof WorkItemCounts> = {
  active: 'active', mine: 'mine', in_review: 'inReview', on_hold: 'onHold', closed: 'closed', all: 'all', archived: 'archived',
};

/**
 * Work items list (design row 1 option A: tabs with counts, filters, table). Phones show cards and open the
 * item in the bottom sheet (row 7 B); tablets and open foldables show the list and the item side by side
 * (row 8 B, two panes).
 */
@Component({
  selector: 'lawms-work-items-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatMenuModule, MatPaginatorModule, MatSelectModule,
    TranslatePipe, IconComponent, PersonPickerComponent, WorkItemDetailComponent, ...CHIPS,
  ],
  templateUrl: './work-items-list.component.html',
  styleUrl: './work-items-list.component.scss',
})
export class WorkItemsListComponent {
  private readonly api = inject(WorkItemsApi);
  private readonly store = inject(WorkItemsStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;
  protected readonly TABS = TABS;
  protected readonly STATUSES = STATUSES;
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly LEVELS = LEVELS;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} });
  protected readonly query = computed(() => queryFromParams(this.params()));
  protected readonly filters = computed(() => filterCount(this.query()));
  protected readonly categories = computed(() => this.store.categories());
  protected readonly result = signal<PagedResult<WorkItemListItem> | null>(null);
  protected readonly counts = signal<WorkItemCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly owner = signal<PersonOption[]>([]);
  /** Two panes (tablet / foldable): the item shown next to the list. */
  protected readonly selected = signal<string | null>(null);
  protected readonly twoPanes = computed(() => this.viewport.rail());
  protected readonly canCreate = computed(() => this.auth.has(P.workItems.create));
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;
  private lastCountsKey = '';

  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const q = this.query();
      untracked(() => {
        this.searchText.set(q.q ?? '');
        if (!q.ownerId) this.owner.set([]);
        void this.load(q);
      });
    });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => { this.lastCountsKey = ''; void this.load(this.query()); });
    // List refreshes when the tab comes back into focus (no realtime in this feature, 06-frontend §3).
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => { this.lastCountsKey = ''; void this.load(this.query()); });
    if (this.route.snapshot.queryParamMap.get('new') === '1' && this.canCreate()) queueMicrotask(() => this.create());
  }

  protected count(tab: WorkItemTab): number | null {
    const c = this.counts();
    return c ? c[COUNT_KEY[tab]] : null;
  }

  /** Status and closing dates belong to the tab they were set on: kept, they would leave most other tabs empty. */
  protected setTab(tab: WorkItemTab): void {
    this.navigate({ ...this.query(), tab, page: 1, status: [], closedFrom: undefined, closedTo: undefined });
  }

  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }

  protected setFilter<K extends keyof WorkItemQuery>(key: K, value: WorkItemQuery[K]): void {
    this.navigate({ ...this.query(), [key]: value, page: 1 });
  }

  protected setOwner(people: PersonOption[]): void {
    this.owner.set(people);
    this.setFilter('ownerId', people[0]?.user.id);
  }

  protected setSort(sort: WorkItemSort): void { this.navigate({ ...this.query(), sort, page: 1 }); }

  protected clearFilters(): void {
    this.owner.set([]);
    this.navigate({ tab: this.query().tab, q: this.query().q, page: 1, pageSize: this.query().pageSize, sort: this.query().sort });
  }

  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }

  protected name(i: WorkItemListItem): string { return this.language.pick(i.owner.fullNameAr, i.owner.fullNameEn); }
  protected category(i: WorkItemListItem): string { return this.language.pick(i.category.nameAr, i.category.nameEn); }
  protected updated(i: WorkItemListItem): string { return formatRelative(i.updatedAt, this.language.lang()); }
  protected optionLabel(group: string, key: string): string { return this.language.t(`workItems.${group}.${key}`); }

  /** A plain click opens the item next to the list; modified clicks keep the link (new tab, copy link). */
  protected openFromLink(e: MouseEvent, item: WorkItemListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(item.reference);
  }

  protected open(reference: string): void {
    if (this.twoPanes()) { this.selected.set(reference); return; }
    this.panel.open({
      component: WorkItemDetailComponent,
      inputs: { reference, inPanel: true },
      title: 'workItems.detail.panelTitle',
      fullPageUrl: ['/work-items', reference],
    });
  }

  protected isOpen(reference: string): boolean {
    return this.twoPanes() ? this.selected() === reference : this.panel.isOpen('reference', reference);
  }

  /** Desktop: the form opens in the side panel (row 4 A); phone: its own page. */
  protected create(): void {
    if (this.viewport.phone()) { void this.router.navigate(['/work-items/new']); return; }
    this.panel.open({ component: CreateWorkItemComponent, inputs: { inPanel: true }, title: 'workItems.create.title', fullPageUrl: ['/work-items/new'] });
  }

  private navigate(q: WorkItemQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: paramsFromQuery(q), replaceUrl: false });
  }

  private async load(q: WorkItemQuery): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    const countsKey = JSON.stringify({ ...q, tab: null, page: null, pageSize: null, sort: null });
    if (countsKey !== this.lastCountsKey) {
      this.lastCountsKey = countsKey;
      firstValueFrom(this.api.counts(q)).then((c) => this.counts.set(c)).catch(() => this.counts.set(null));
    }
    try {
      const r = await firstValueFrom(this.api.list(q));
      if (id !== this.requestId) return;
      this.result.set(r);
      if (this.twoPanes() && !this.selected() && r.items[0]) this.selected.set(r.items[0].reference);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
