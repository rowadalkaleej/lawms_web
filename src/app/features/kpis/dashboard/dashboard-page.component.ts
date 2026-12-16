import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpParams } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { LookupsStore } from '../../../core/lookups/lookups.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { TaskDetailComponent } from '../../tasks/detail/task-detail.component';
import { PersonOption } from '../../work-items/data/work-item.models';
import { CATEGORY_LIST } from '../../work-items/data/work-items.store';
import { PersonComponent } from '../../work-items/shared/chips';
import { KpiApi, periodParams } from '../data/kpi.api';
import { CategoryKpis, Dashboard, DashboardOverdue, DashboardTile, KpiDefinitions, PeriodQuery } from '../data/kpi.models';
import { HBarsComponent, TrendChartComponent } from '../shared/kpi-charts';
import { KpiRateComponent } from '../shared/kpi-chips';
import { monthLabel, num, percent, toneOf } from '../shared/kpi-format';
import { ExportMenuComponent } from '../shared/export-menu.component';
import { PeriodPickerComponent, periodFromParams, periodToParams } from '../shared/period-picker.component';

const TILE_ICON: Record<string, IconName> = {
  active_items: 'briefcase', items_closed: 'archive', open_tasks: 'tasks', tasks_completed: 'check', overdue_tasks: 'alert', unassigned_tasks: 'user',
  reviews_waiting: 'flag', routings_waiting: 'inbox', due_soon: 'calendar', on_time_rate: 'clock',
};

/** Management dashboard (design row 1 A): tiles grid, assigned vs completed trend, active items by category, overdue tasks; tab "By category" (X10). */
@Component({
  selector: 'lawms-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FormsModule, MatSelectModule, MatFormFieldModule, RouterLink, IconComponent, PersonPickerComponent, PersonComponent, HBarsComponent,
    TrendChartComponent, KpiRateComponent, ExportMenuComponent, PeriodPickerComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ t('dashboard.title') }}</h1><p>{{ t('dashboard.subtitle') }}</p></div>
      <lawms-kpi-export [excel]="excel" />
    </div>
    <div class="filters">
      <lawms-period-picker [value]="period()" (changed)="setPeriod($event)" />
      <span class="grow"></span>
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="sel">
        <mat-label>{{ t('dashboard.category') }}</mat-label>
        <mat-select [ngModel]="categoryId()" (ngModelChange)="setCategory($event)" data-testid="dash-category">
          <mat-option [value]="null">{{ t('dashboard.allCategories') }}</mat-option>
          @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> }
        </mat-select>
      </mat-form-field>
      @if (canPickPerson) {
        <div class="person"><lawms-wi-person-picker [selected]="person()" (selectedChange)="setPerson($event)" [max]="1" label="dashboard.allPeople" permission="tasks.read" testId="dash-person" /></div>
      }
    </div>
    <nav class="tabs" role="tablist">
      <button type="button" role="tab" [class.on]="tab() === 'overview'" [attr.aria-selected]="tab() === 'overview'" (click)="tab.set('overview')" data-testid="dash-tab-overview">{{ t('dashboard.tabOverview') }}</button>
      <button type="button" role="tab" [class.on]="tab() === 'categories'" [attr.aria-selected]="tab() === 'categories'" (click)="openCategories()" data-testid="dash-tab-categories">{{ t('dashboard.tabCategories') }}</button>
    </nav>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (tab() === 'overview') {
      @if (data(); as d) {
        <section class="tiles" data-testid="dash-tiles">
          @for (x of d.tiles; track x.code) {
            @if (x.link) {
              <a class="lawms-card tile" [class]="'lawms-card tile tn-' + x.tone" [routerLink]="path(x.link)" [queryParams]="query(x.link)" [attr.data-testid]="'tile-' + x.code">
                <ng-container [ngTemplateOutlet]="tileBody" [ngTemplateOutletContext]="{ $implicit: x }" /></a>
            } @else {
              <div [class]="'lawms-card tile tn-' + x.tone" [attr.data-testid]="'tile-' + x.code"><ng-container [ngTemplateOutlet]="tileBody" [ngTemplateOutletContext]="{ $implicit: x }" /></div>
            }
          }
        </section>
        <ng-template #tileBody let-x>
          <span class="ic"><lawms-icon [name]="icon(x.code)" [size]="20" /></span>
          <span class="tx"><span class="lb">{{ t('dashboard.tiles.' + x.code) }}</span><strong>{{ tileValue(x) }}</strong></span>
        </ng-template>
        <div class="two">
          <section class="lawms-card box">
            <h2>{{ t('dashboard.trendTitle') }}</h2>
            <lawms-trend-chart [labels]="trendLabels()" [series]="trendSeries()" [caption]="t('dashboard.trendTitle')" />
          </section>
          <section class="lawms-card box">
            <h2>{{ t('dashboard.byCategoryTitle') }}</h2>
            <lawms-hbars [rows]="categoryBars()" [empty]="t('dashboard.noItems')" />
          </section>
        </div>
        <section class="lawms-card box">
          <h2>{{ t('dashboard.overdueTitle') }} @if (d.overdueTotal > d.overdue.length) { <small>{{ t('dashboard.overdueMore', { shown: d.overdue.length, total: d.overdueTotal }) }}</small> }</h2>
          <div class="scroll">
            <table class="tbl" data-testid="dash-overdue">
              <thead><tr><th>{{ t('tasks.fields.reference') }}</th><th>{{ t('tasks.fields.title') }}</th><th>{{ t('tasks.fields.assignee') }}</th><th>{{ t('dashboard.lateSince') }}</th><th>{{ t('dashboard.delayReason') }}</th></tr></thead>
              <tbody>
                @for (o of d.overdue; track o.taskId) {
                  <tr (click)="openTask(o)" class="click" tabindex="0" (keydown.enter)="openTask(o)">
                    <td class="ltr ref">{{ o.reference }}</td><td>{{ o.title }}</td><td><lawms-wi-person [user]="o.assignee" [size]="24" /></td>
                    <td class="late">{{ t('dashboard.daysLate', { n: o.daysLate }) }}</td><td>{{ o.delayReason ? reason(o.delayReason) : '—' }}</td>
                  </tr>
                } @empty { <tr><td colspan="5" class="muted">{{ t('dashboard.noOverdue') }}</td></tr> }
              </tbody>
            </table>
          </div>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    } @else {
      @if (cats(); as c) {
        @for (block of [{ key: 'categories', rows: c.categories }, { key: 'taskTypes', rows: c.taskTypes }]; track block.key) {
          <section class="lawms-card box">
            <h2>{{ t('dashboard.cat.' + block.key) }}</h2>
            <div class="scroll">
              <table class="tbl" [attr.data-testid]="'dash-' + block.key">
                <thead><tr><th>{{ t('dashboard.cat.name') }}</th><th>{{ t('dashboard.cat.completed') }}</th><th>{{ t('dashboard.cat.onTime') }}</th><th>{{ t('dashboard.cat.days') }}</th><th>{{ t('dashboard.cat.reviewHours') }}</th><th>{{ t('dashboard.cat.openNow') }}</th></tr></thead>
                <tbody>
                  @for (r of block.rows; track r.id ?? r.labelEn) {
                    <tr><td>{{ language.pick(r.labelAr, r.labelEn) }}</td><td>{{ r.completed }}</td><td><lawms-kpi-rate [rate]="r.onTimeRate" [tone]="rateTone(r.onTimeRate.value)" /></td>
                      <td>{{ n(r.completionDaysMedian) }}</td><td>{{ n(r.reviewHoursMedian) }}</td><td>{{ r.openNow }}</td></tr>
                  } @empty { <tr><td colspan="6" class="muted">{{ t('dashboard.noItems') }}</td></tr> }
                </tbody>
              </table>
            </div>
          </section>
        }
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .grow { flex: 1; }
    .sel { width: 200px; }
    .person { width: 240px; }
    .tabs { display: flex; gap: 22px; border-bottom: 1px solid var(--lawms-line); }
    .tabs button { border: 0; background: none; font: inherit; padding: 10px 2px; color: var(--lawms-muted); cursor: pointer; border-bottom: 3px solid transparent; }
    .tabs button.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
    .tile { display: flex; align-items: center; gap: 12px; padding: 14px 16px; text-decoration: none; color: inherit; border: 1px solid transparent; }
    a.tile:hover { border-color: #b8c4dd; }
    a.tile:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
    .ic { width: 44px; height: 44px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; background: var(--lawms-tint); color: var(--lawms-navy); flex: 0 0 44px; }
    .tn-alert .ic { background: var(--lawms-red-text); color: #fff; }
    .tn-warn .ic { background: #feebdb; color: var(--lawms-orange-text); }
    .tn-good .ic { background: #e3f4ea; color: var(--lawms-green-text); }
    .tn-low .ic { background: #fde4e4; color: var(--lawms-red-text); }
    .tx { display: flex; flex-direction: column; min-width: 0; }
    .lb { font-size: 13px; color: var(--lawms-muted); }
    .tx strong { font-size: 26px; color: #1d2433; }
    .two { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; }
    .box { padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .box h2 { margin: 0; font-size: 17px; color: var(--lawms-navy); display: flex; gap: 8px; align-items: baseline; }
    .box h2 small { font-size: 12.5px; color: var(--lawms-muted); font-weight: 400; }
    .scroll { overflow-x: auto; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 10px 12px; border-bottom: 1px solid var(--lawms-line); white-space: nowrap; }
    .tbl td { padding: 12px; border-bottom: 1px solid var(--lawms-line); }
    .click { cursor: pointer; } .click:hover { background: #f6f8fc; }
    .ref { color: var(--lawms-muted); white-space: nowrap; }
    .late { color: var(--lawms-red-text); font-weight: 700; white-space: nowrap; }
    .muted { color: var(--lawms-muted); }
    @media (max-width: 900px) { .filters > *:not(.grow) { flex: 1 1 100%; } .filters .grow { display: none; } .filters .person, .filters .sel { width: 100%; } .two { grid-template-columns: 1fr; } .tiles { grid-template-columns: 1fr 1fr; } .tx strong { font-size: 22px; } }
  `,
})
export class DashboardPageComponent {
  private readonly api = inject(KpiApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly lookups = inject(LookupsStore);
  protected readonly language = inject(LanguageService);
  protected readonly canPickPerson = inject(AuthStore).hasAny([P.performance.viewTeam, P.workload.view]);
  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Record<string, string> });
  protected readonly period = computed(() => periodFromParams(this.params(), this.defs()?.defaultPeriod));
  protected readonly categoryId = computed(() => this.params()['categoryId'] ?? null);
  protected readonly person = signal<PersonOption[]>([]);
  protected readonly tab = signal<'overview' | 'categories'>('overview');
  protected readonly data = signal<Dashboard | null>(null);
  protected readonly cats = signal<CategoryKpis | null>(null);
  protected readonly error = signal('');
  private readonly defs = signal<KpiDefinitions | null>(null);
  protected readonly categories = computed(() => this.lookups.items(CATEGORY_LIST));
  private seq = 0;

  constructor() {
    void this.lookups.ensure();
    firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined);
    effect(() => { void this.load(this.period(), this.categoryId(), this.person()[0]?.user.id ?? null); });
    // Refetch on focus and every 2 minutes while visible (06-frontend §3).
    const tick = setInterval(() => { if (document.visibilityState === 'visible') void this.load(this.period(), this.categoryId(), this.person()[0]?.user.id ?? null, true); }, 120_000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected n(v: number | null): string { return num(v, this.language.lang()); }
  protected icon(code: string): IconName { return TILE_ICON[code] ?? 'chart'; }
  protected tileValue(x: DashboardTile): string { return x.code === 'on_time_rate' ? percent(x.value, this.language.lang()) : x.value === null ? '—' : String(x.value); }
  protected rateTone(v: number | null) { return toneOf(v, this.defs()?.kpis.find((k) => k.code === 'on_time_rate'), this.defs()); }
  protected reason(code: string): string { const r = this.defs()?.delayReasons.find((x) => x.value === code); return r ? this.language.pick(r.labelAr, r.labelEn) : code; }
  protected path(link: string): string { return link.split('?')[0]; }
  protected query(link: string): Record<string, string> { return Object.fromEntries(new URLSearchParams(link.split('?')[1] ?? '')); }
  protected readonly trendLabels = computed(() => (this.data()?.trend ?? []).map((p) => monthLabel(p.month, this.language.lang())));
  protected readonly trendSeries = computed(() => {
    const tr = this.data()?.trend ?? [];
    return [
      { key: 'assigned', label: this.t('dashboard.assigned'), values: tr.map((p) => p.assigned), tone: 'light' as const },
      { key: 'completed', label: this.t('dashboard.completed'), values: tr.map((p) => p.completed), tone: 'navy' as const },
    ];
  });
  protected readonly categoryBars = computed(() => (this.data()?.byCategory ?? []).map((c) => ({ label: this.language.pick(c.labelAr, c.labelEn), value: c.active })));

  protected setPeriod(p: PeriodQuery): void { void this.router.navigate([], { queryParams: periodToParams(p), queryParamsHandling: 'merge', replaceUrl: true }); this.cats.set(null); if (this.tab() === 'categories') this.openCategories(); }
  protected setCategory(id: string | null): void { void this.router.navigate([], { queryParams: { categoryId: id }, queryParamsHandling: 'merge', replaceUrl: true }); }
  protected setPerson(p: PersonOption[]): void { this.person.set(p); }

  protected readonly excel = () => {
    let p = periodParams(this.period(), new HttpParams());
    if (this.categoryId()) p = p.set('categoryId', this.categoryId()!);
    const who = this.person()[0]?.user.id;
    if (who) p = p.set('userId', who);
    return this.api.export('dashboard', p, this.language.lang());
  };

  protected openCategories(): void {
    this.tab.set('categories');
    if (this.cats()) return;
    firstValueFrom(this.api.categories(this.period())).then((c) => this.cats.set(c)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected openTask(o: DashboardOverdue): void {
    this.panel.open({ component: TaskDetailComponent, inputs: { reference: o.reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', o.reference] });
  }

  private async load(period: PeriodQuery, categoryId: string | null, userId: string | null, quiet = false): Promise<void> {
    const mine = ++this.seq;
    if (!quiet) this.error.set('');
    try {
      const d = await firstValueFrom(this.api.dashboard(period, categoryId, userId));
      if (mine === this.seq) this.data.set(d);
    } catch (e) {
      if (mine === this.seq && !quiet) this.error.set(errorMessage(this.language, e));
    }
  }
}
