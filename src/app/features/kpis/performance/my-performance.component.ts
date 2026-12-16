import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { KpiApi } from '../data/kpi.api';
import { KpiDefinitions, PeriodQuery, PersonPerformance } from '../data/kpi.models';
import { KpiRingComponent } from '../shared/kpi-chips';
import { ExportMenuComponent } from '../shared/export-menu.component';
import { PeriodPickerComponent, periodFromParams, periodToParams } from '../shared/period-picker.component';
import { KpiDefinitionsComponent } from './definitions-panel.component';
import { KpiCell, formatKpi, kpiCell, kpiName } from './kpi-rows';
import { PerformanceTabsComponent } from './performance-tabs.component';
import { RecordsComponent } from './records.component';

const RINGS = ['on_time_rate', 'completion_rate', 'first_pass_rate', 'effort_accuracy'];
const TABLE = ['completed', 'assigned', 'overdue_now', 'completion_days', 'review_turnaround', 'avg_rework', 'routing_response', 'routing_on_time',
  'items_closed', 'items_on_time', 'quality', 'hours_logged'];

/** My performance (design row 5 B): scorecard with rate rings, then a table with the target and the team median (X15). */
@Component({
  selector: 'lawms-my-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, IconComponent, KpiRingComponent, ExportMenuComponent, PeriodPickerComponent, PerformanceTabsComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ t('performance.mineTitle') }}</h1><p>{{ t('performance.mineSubtitle') }}</p></div>
      <div class="acts">
        <button mat-stroked-button type="button" (click)="howTo()" data-testid="perf-how"><lawms-icon name="info" [size]="16" class="gap" />{{ t('kpi.how') }}</button>
        <lawms-kpi-export />
      </div>
    </div>
    <lawms-performance-tabs />
    <lawms-period-picker [value]="period()" (changed)="setPeriod($event)" />
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (data(); as d) {
      <section class="rings" data-testid="perf-rings">
        @for (c of rings(); track c.code) {
          <button type="button" class="lawms-card ring" (click)="records(c.code)" [attr.data-testid]="'ring-' + c.code">
            <lawms-kpi-ring [value]="c.value" [tone]="c.tone" [label]="name(c.code)" [text]="c.text" />
            <strong>{{ name(c.code) }}</strong>
            <small>{{ ringSub(c) }}</small>
          </button>
        }
      </section>
      <section class="lawms-card box">
        <table class="tbl" data-testid="perf-table">
          <thead><tr><th>{{ t('performance.kpi') }}</th><th>{{ t('performance.value') }}</th><th>{{ t('kpi.target') }}</th><th>{{ t('performance.teamMedian') }}</th></tr></thead>
          <tbody>
            @for (c of table(); track c.code) {
              <tr class="click" (click)="records(c.code)" tabindex="0" (keydown.enter)="records(c.code)">
                <td>{{ name(c.code) }}</td><td [class]="'v t-' + c.tone">{{ c.text }}@if (c.few) { <span class="few" [title]="t('kpi.fewRecords', { n: c.base ?? 0 })">•</span> }</td>
                <td>{{ target(c.code) }}</td><td>{{ median(c.code) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; }
    .gap { margin-inline-end: 6px; }
    .rings { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
    .ring { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 18px 12px; border: 1px solid transparent; font: inherit; cursor: pointer; color: inherit; }
    .ring:hover { border-color: #b8c4dd; } .ring:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
    .ring strong { font-size: 15px; } .ring small { color: var(--lawms-muted); font-size: 12.5px; }
    .box { padding: 12px 20px; overflow-x: auto; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 12px; border-bottom: 1px solid var(--lawms-line); }
    .tbl td { padding: 12px; border-bottom: 1px solid var(--lawms-line); }
    .click { cursor: pointer; } .click:hover td { background: #f6f8fc; }
    .v { font-weight: 700; } .t-good { color: var(--lawms-green-text); } .t-warn { color: var(--lawms-orange-text); } .t-low { color: var(--lawms-red-text); } .t-na { color: var(--lawms-muted); font-weight: 500; }
    .few { color: var(--lawms-orange); margin-inline-start: 4px; }
    .muted { color: var(--lawms-muted); }
  `,
})
export class MyPerformanceComponent {
  private readonly api = inject(KpiApi);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  private readonly params = toSignal(inject(ActivatedRoute).queryParams, { initialValue: {} as Record<string, string> });
  protected readonly defs = signal<KpiDefinitions | null>(null);
  protected readonly period = computed(() => periodFromParams(this.params(), this.defs()?.defaultPeriod));
  protected readonly data = signal<PersonPerformance | null>(null);
  protected readonly error = signal('');

  constructor() {
    firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined);
    effect(() => { void this.load(this.period()); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected name(code: string): string { return kpiName(code, this.defs(), (a, e) => this.language.pick(a, e)); }
  private cell(code: string): KpiCell { return kpiCell(code, this.data()!.kpis, this.defs(), this.language.lang(), (k, p) => this.t(k, p)); }
  protected readonly rings = computed(() => (this.data() ? RINGS.map((c) => this.cell(c)) : []));
  protected readonly table = computed(() => (this.data() ? TABLE.filter((c) => this.defs()?.kpis.find((d) => d.code === c)?.available !== false).map((c) => this.cell(c)) : []));
  protected ringSub(c: KpiCell): string { return c.rate ? this.t('kpi.ofBase', { n: Math.round(((c.rate.value ?? 0) * c.rate.base) / 100), base: c.rate.base }) : ''; }
  protected target(code: string): string {
    const d = this.defs()?.kpis.find((k) => k.code === code);
    if (d?.target === null || d?.target === undefined) return '—';
    return `${d.direction === 'lower' ? '≤' : '≥'} ${formatKpi(d, d.target, this.language.lang(), (k, p) => this.t(k, p))}`;
  }
  protected median(code: string): string {
    const v = this.data()?.teamMedians[code];
    return v === undefined ? '—' : formatKpi(this.defs()?.kpis.find((k) => k.code === code), v, this.language.lang(), (k, p) => this.t(k, p));
  }

  protected setPeriod(p: PeriodQuery): void { void this.router.navigate([], { queryParams: periodToParams(p), queryParamsHandling: 'merge', replaceUrl: true }); }
  protected howTo(): void { this.panel.open({ component: KpiDefinitionsComponent, title: 'kpi.how', fullPageUrl: ['/performance'] }); }
  protected records(code: string): void {
    const d = this.data();
    if (!d) return;
    this.panel.open({ component: RecordsComponent, inputs: { userId: d.person.user.id, kpi: code, period: this.period(), title: this.name(code) }, title: 'performance.recordsTitle', fullPageUrl: ['/performance'] });
  }

  private async load(p: PeriodQuery): Promise<void> {
    try {
      this.data.set(await firstValueFrom(this.api.me(p)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
