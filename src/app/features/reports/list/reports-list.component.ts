import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { CHIPS } from '../../work-items/shared/chips';
import { CreateReportComponent } from '../create/create-report.component';
import { PagedResult, REPORT_STATUSES, REPORT_TABS, ReportCounts, ReportListItem, ReportQuery, ReportStatus, ReportTab } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';
import { ReportDetailComponent } from '../detail/report-detail.component';
import { REPORT_CHIPS } from '../shared/report-chips';

export type ReportView = 'table' | 'cards';
const VIEW_KEY = 'lawms.reports.view';
/** Card columns of the cards view (row 1 B): reports grouped by where they stand. */
const GROUPS: readonly { key: string; statuses: ReportStatus[] }[] = [
  { key: 'draft', statuses: ['draft'] }, { key: 'in_approval', statuses: ['in_approval'] }, { key: 'approved', statuses: ['approved', 'issued'] },
  { key: 'cancelled', statuses: ['cancelled'] },
];

export function reportQueryFromParams(p: Params): ReportQuery {
  const tab = REPORT_TABS.includes(p['tab']) ? (p['tab'] as ReportTab) : 'mine';
  const status = typeof p['status'] === 'string' && p['status'] ? (p['status'].split(',').filter((s: string) => REPORT_STATUSES.includes(s as ReportStatus)) as ReportStatus[]) : undefined;
  return {
    tab, status: status?.length ? status : undefined, typeId: p['typeId'] || undefined, q: p['q'] || undefined, includeArchived: p['archived'] === 'true' || undefined,
    sort: p['sort'] || undefined, page: Math.max(1, Number(p['page']) || 1), pageSize: [10, 25, 50, 100].includes(Number(p['size'])) ? Number(p['size']) : 25,
  };
}
export function reportParamsFromQuery(q: ReportQuery): Params {
  return {
    tab: q.tab === 'mine' ? null : q.tab, status: q.status?.length ? q.status.join(',') : null, typeId: q.typeId ?? null, q: q.q ?? null,
    archived: q.includeArchived ? 'true' : null, sort: q.sort ?? null, page: q.page > 1 ? q.page : null, size: q.pageSize !== 25 ? q.pageSize : null,
  };
}

/**
 * Reports list (design row 1: A table with tabs, plus B cards grouped by status behind a view switch, owner's pick
 * "A and B"). Phones show cards (row 10 A); the foldable shows the table (row 11 A). A report opens in the side
 * panel (row 2 A).
 */
@Component({
  selector: 'lawms-reports-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent, ...CHIPS, ...REPORT_CHIPS],
  templateUrl: './reports-list.component.html',
  styleUrl: './reports-list.component.scss',
})
export class ReportsListComponent {
  private readonly api = inject(ReportsApi);
  protected readonly store = inject(ReportsStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly TABS = REPORT_TABS;
  protected readonly STATUSES = REPORT_STATUSES;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly query = computed(() => reportQueryFromParams(this.params()));
  protected readonly filters = computed(() => { const q = this.query(); return (q.status?.length ? 1 : 0) + (q.typeId ? 1 : 0) + (q.includeArchived ? 1 : 0); });
  protected readonly result = signal<PagedResult<ReportListItem> | null>(null);
  protected readonly counts = signal<ReportCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly view = signal<ReportView>(readView());
  /** Phones always show cards (row 10 A). */
  protected readonly cards = computed(() => this.viewport.phone() || this.view() === 'cards');
  protected readonly canCreate = computed(() => this.store.meta()?.canCreate ?? false);
  protected readonly groups = computed(() => {
    const items = this.result()?.items ?? [];
    return GROUPS.map((g) => ({ key: g.key, items: items.filter((r) => g.statuses.includes(r.status)) })).filter((g) => g.items.length);
  });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const q = this.query();
      untracked(() => { this.searchText.set(q.q ?? ''); void this.load(q); });
    });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    if (this.route.snapshot.queryParamMap.get('new') === '1') queueMicrotask(() => this.create());
  }

  protected count(t: ReportTab): number | null { const c = this.counts(); return c ? c[t] : null; }
  protected setTab(tab: ReportTab): void { this.navigate({ ...this.query(), tab, page: 1 }); }
  protected setView(v: ReportView): void { this.view.set(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }
  protected setFilter<K extends keyof ReportQuery>(key: K, value: ReportQuery[K]): void { this.navigate({ ...this.query(), [key]: value, page: 1 }); }
  protected clearFilters(): void { const q = this.query(); this.navigate({ tab: q.tab, q: q.q, page: 1, pageSize: q.pageSize }); }
  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }
  protected typeName(r: ReportListItem): string { return this.language.pick(r.type.nameAr, r.type.nameEn); }
  protected stepText(r: ReportListItem): string {
    const s = r.currentStep;
    if (!s) return '';
    return this.language.t('reports.list.stepOf', { n: s.position, of: s.of, name: this.language.pick(s.nameAr, s.nameEn) });
  }

  protected openFromLink(e: MouseEvent, r: ReportListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(r.reference);
  }
  protected open(reference: string): void {
    if (this.viewport.phone()) { void this.router.navigate(['/reports', reference]); return; }
    this.panel.open({ component: ReportDetailComponent, inputs: { reference, inPanel: true }, title: 'reports.panelTitle', fullPageUrl: ['/reports', reference] });
  }
  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }

  /** Desktop and tablets: the form in the side panel (row 5 A); phones: its own page. */
  protected create(): void {
    if (!this.canCreate() && this.store.meta()) return;
    if (this.viewport.phone()) { void this.router.navigate(['/reports/new']); return; }
    this.panel.open({ component: CreateReportComponent, inputs: { inPanel: true }, title: 'reports.create.title', fullPageUrl: ['/reports/new'] });
  }

  private navigate(q: ReportQuery): void { void this.router.navigate([], { relativeTo: this.route, queryParams: reportParamsFromQuery(q) }); }

  private async load(q: ReportQuery): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    firstValueFrom(this.api.counts()).then((c) => id === this.requestId && this.counts.set(c)).catch(() => undefined);
    try {
      const r = await firstValueFrom(this.api.list(q));
      if (id === this.requestId) this.result.set(r);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}

function readView(): ReportView {
  try { return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'table'; } catch { return 'table'; }
}
