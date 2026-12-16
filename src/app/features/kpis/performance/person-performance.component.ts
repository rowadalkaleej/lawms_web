import { ChangeDetectionStrategy, Component, DOCUMENT, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { KpiApi } from '../data/kpi.api';
import { KpiDefinitions, PerformanceTrend, PeriodQuery, PersonPerformance } from '../data/kpi.models';
import { TrendChartComponent } from '../shared/kpi-charts';
import { KpiAwayComponent } from '../shared/kpi-chips';
import { monthLabel } from '../shared/kpi-format';
import { ExportMenuComponent } from '../shared/export-menu.component';
import { PeriodPickerComponent, periodFromParams, periodToParams } from '../shared/period-picker.component';
import { KpiCell, formatKpi, kpiCell, kpiName } from './kpi-rows';
import { RecordsComponent } from './records.component';
import { SummaryDialogComponent } from './summary-dialog.component';

const CARDS = ['completed', 'on_time_rate', 'first_pass_rate', 'completion_days', 'quality', 'routing_response', 'review_turnaround', 'items_closed'];
const SUMMARY = ['assigned', 'completed', 'completion_rate', 'on_time_rate', 'overdue_now', 'completion_days', 'review_turnaround', 'first_pass_rate',
  'routing_response', 'routing_on_time', 'items_closed', 'effort_accuracy', 'hours_logged', 'quality'];

/**
 * One person's performance (design row 7 A): header, KPI cards with the team median (X15), 6-month trend; a card opens
 * the records behind it in the side panel. Team viewers can print a performance summary (X14): nothing is stored.
 */
@Component({
  selector: 'lawms-person-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, AvatarComponent, KpiAwayComponent, TrendChartComponent, ExportMenuComponent, PeriodPickerComponent],
  template: `
    @if (data(); as d) {
      <div class="lawms-page-head">
        <div class="who">
          <lawms-avatar [userId]="d.person.user.id" [name]="pname()" [gender]="d.person.user.gender" [photoVersion]="d.person.user.photoVersion" [size]="56" [decorative]="true" />
          <div><h1 data-testid="perf-person-name">{{ pname() }}</h1><p>{{ language.pick(d.person.jobTitleAr, d.person.jobTitleEn) }}</p></div>
          @if (!d.person.available) { <lawms-kpi-away [until]="d.person.awayUntil" /> }
        </div>
        <div class="acts">
          @if (canTeam) { <a class="back" routerLink="/performance/team" queryParamsHandling="preserve"><lawms-icon name="arrow" [size]="15" class="flip" />{{ t('performance.teamTitle') }}</a> }
          <lawms-kpi-export [summary]="canSummary()" (summaryRequested)="summary()" />
        </div>
      </div>
      <lawms-period-picker [value]="period()" (changed)="setPeriod($event)" />
      <section class="cards" data-testid="perf-cards">
        @for (c of cards(); track c.code) {
          <button type="button" class="lawms-card card" (click)="records(c.code)" [attr.data-testid]="'card-' + c.code">
            <span class="lb">{{ name(c.code) }}</span>
            <strong [class]="'t-' + c.tone">{{ c.text }}@if (c.few) { <span class="few" [title]="t('kpi.fewRecords', { n: c.base ?? 0 })">•</span> }</strong>
            @if (c.rate) { <small>{{ t('kpi.ofBase', { n: done(c), base: c.rate.base }) }}</small> } @else if (c.base) { <small>{{ t('kpi.basedOn', { n: c.base }) }}</small> }
            @if (median(c.code); as m) { <small class="med">{{ t('performance.medianIs', { v: m }) }}</small> }
          </button>
        }
      </section>
      <section class="lawms-card box">
        <h2>{{ t('performance.trendTitle') }}</h2>
        <lawms-trend-chart [labels]="trendLabels()" [series]="trendSeries()" [caption]="t('performance.trendTitle')" />
      </section>
      <!-- X14 print layout: shown only while the summary prints -->
      <section class="kpi-print" aria-hidden="true">
        <h1>{{ t('performance.summary.heading') }}</h1>
        <p><strong>{{ pname() }}</strong> · {{ language.pick(d.person.jobTitleAr, d.person.jobTitleEn) }}</p>
        <p>{{ t('performance.summary.period', { from: day(d.period.from), to: day(d.period.to) }) }} · {{ t('performance.summary.generated', { date: day(today) }) }}</p>
        <table class="ptbl"><thead><tr><th>{{ t('performance.kpi') }}</th><th>{{ t('performance.value') }}</th><th>{{ t('performance.teamMedian') }}</th></tr></thead>
          <tbody>@for (c of summaryRows(); track c.code) { <tr><td>{{ name(c.code) }}</td><td>{{ c.text }}</td><td>{{ median(c.code) || '—' }}</td></tr> }</tbody></table>
        @if (comment()) { <h2>{{ t('performance.summary.comment') }}</h2><p class="cm">{{ comment() }}</p> }
        <p class="foot">{{ t('performance.summary.footer') }}</p>
      </section>
    } @else if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @else { <p class="muted">{{ t('common.loading') }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .who { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .who h1 { margin: 0; } .who p { margin: 0; }
    .acts { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
    .back { display: inline-flex; gap: 6px; align-items: center; color: var(--lawms-navy); text-decoration: none; font-size: 14px; }
    .flip { transform: scaleX(-1); } :host-context([dir=ltr]) .flip { transform: none; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px; }
    .card { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px 16px; border: 1px solid transparent; font: inherit; cursor: pointer; color: inherit; text-align: start; }
    .card:hover { border-color: #b8c4dd; } .card:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
    .lb { font-size: 13px; color: var(--lawms-muted); }
    .card strong { font-size: 26px; color: #1d2433; }
    .t-good { color: var(--lawms-green-text) !important; } .t-warn { color: var(--lawms-orange-text) !important; } .t-low { color: var(--lawms-red-text) !important; } .t-na { color: var(--lawms-muted) !important; font-size: 20px !important; }
    .card small { color: var(--lawms-muted); font-size: 12.5px; }
    .few { color: var(--lawms-orange); font-size: 18px; margin-inline-start: 4px; }
    .box { padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; }
    .box h2 { margin: 0; font-size: 17px; color: var(--lawms-navy); }
    .muted { color: var(--lawms-muted); }
    .kpi-print { padding: 24px; color: #000; }
    .kpi-print h1 { font-size: 22px; margin: 0 0 8px; } .kpi-print h2 { font-size: 16px; margin: 18px 0 6px; }
    .ptbl { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    .ptbl th, .ptbl td { border: 1px solid #bbb; padding: 6px 8px; text-align: start; }
    .cm { white-space: pre-wrap; } .foot { margin-top: 24px; font-size: 11px; color: #555; }
  `,
})
export class PersonPerformanceComponent {
  private readonly api = inject(KpiApi);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly dialog = inject(MatDialog);
  private readonly doc = inject(DOCUMENT);
  protected readonly language = inject(LanguageService);
  protected readonly canTeam = inject(AuthStore).has(P.performance.viewTeam);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Record<string, string> });
  private readonly userId = toSignal(this.route.paramMap.pipe(map((p) => p.get('userId') ?? '')), { initialValue: '' });
  protected readonly defs = signal<KpiDefinitions | null>(null);
  protected readonly period = computed(() => periodFromParams(this.params(), this.defs()?.defaultPeriod));
  protected readonly data = signal<PersonPerformance | null>(null);
  protected readonly trend = signal<PerformanceTrend | null>(null);
  protected readonly error = signal('');
  protected readonly comment = signal('');
  protected readonly today = new Date().toISOString();

  constructor() {
    firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined);
    effect(() => { const id = this.userId(); if (id) void this.load(id, this.period()); });
    effect(() => { const id = this.userId(); if (id) firstValueFrom(this.api.trend(id, 6)).then((t) => this.trend.set(t)).catch(() => this.trend.set(null)); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected readonly pname = computed(() => { const u = this.data()?.person.user; return u ? this.language.pick(u.fullNameAr, u.fullNameEn) : ''; });
  protected readonly canSummary = computed(() => this.canTeam && this.data()?.isSelf === false);
  protected name(code: string): string { return kpiName(code, this.defs(), (a, e) => this.language.pick(a, e)); }
  protected day(v: string): string { return formatDate(v.length === 10 ? `${v}T00:00:00` : v, this.language.lang()); }
  private cell(code: string): KpiCell { return kpiCell(code, this.data()!.kpis, this.defs(), this.language.lang(), (k, p) => this.t(k, p)); }
  protected readonly cards = computed(() => (this.data() ? CARDS.map((c) => this.cell(c)) : []));
  protected readonly summaryRows = computed(() => (this.data() ? SUMMARY.map((c) => this.cell(c)) : []));
  protected done(c: KpiCell): number { return Math.round(((c.rate?.value ?? 0) * (c.rate?.base ?? 0)) / 100); }
  protected median(code: string): string {
    const v = this.data()?.teamMedians[code];
    return v === undefined ? '' : formatKpi(this.defs()?.kpis.find((k) => k.code === code), v, this.language.lang(), (k, p) => this.t(k, p));
  }
  protected readonly trendLabels = computed(() => (this.trend()?.months ?? []).map((m) => monthLabel(m.month, this.language.lang())));
  protected readonly trendSeries = computed(() => {
    const ms = this.trend()?.months ?? [];
    return [
      { key: 'assigned', label: this.t('dashboard.assigned'), values: ms.map((m) => m.assigned), tone: 'light' as const },
      { key: 'completed', label: this.t('dashboard.completed'), values: ms.map((m) => m.completed), tone: 'navy' as const },
    ];
  });

  protected setPeriod(p: PeriodQuery): void { void this.router.navigate([], { queryParams: periodToParams(p), queryParamsHandling: 'merge', replaceUrl: true }); }
  protected records(code: string): void {
    this.panel.open({ component: RecordsComponent, inputs: { userId: this.userId(), kpi: code, period: this.period(), title: this.name(code) }, title: 'performance.recordsTitle', fullPageUrl: ['/performance', this.userId()] });
  }

  protected async summary(): Promise<void> {
    const comment = await firstValueFrom(this.dialog.open(SummaryDialogComponent, { width: '520px' }).afterClosed());
    if (comment === undefined) return;
    const d = this.data();
    if (!d) return;
    this.comment.set(comment);
    const body = this.doc.body;
    body.classList.add('kpi-printing');
    setTimeout(() => {
      window.print();
      body.classList.remove('kpi-printing');
      firstValueFrom(this.api.summaryGenerated(d.person.user.id, d.period.from, d.period.to)).catch(() => undefined);
    }, 50);
  }

  private async load(id: string, p: PeriodQuery): Promise<void> {
    try {
      this.data.set(await firstValueFrom(this.api.personPerformance(id, p)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
