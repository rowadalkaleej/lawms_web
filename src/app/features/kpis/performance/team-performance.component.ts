import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { KpiApi, periodParams } from '../data/kpi.api';
import { KpiDefinitions, KpiPerson, LetterReport, LetterReportRow, PerformanceTeam, PeriodQuery, RoutingReport } from '../data/kpi.models';
import { KpiAwayComponent, KpiRateComponent } from '../shared/kpi-chips';
import { num, toneOf } from '../shared/kpi-format';
import { ExportMenuComponent } from '../shared/export-menu.component';
import { PeriodPickerComponent, periodFromParams, periodToParams } from '../shared/period-picker.component';
import { TargetsEditorComponent } from '../settings/targets-editor.component';
import { KpiCell, formatKpi, kpiCell, kpiName } from './kpi-rows';
import { PerformanceTabsComponent } from './performance-tabs.component';

const COLS = ['completed', 'on_time_rate', 'first_pass_rate', 'review_turnaround', 'routing_response', 'quality'];

const LETTER_COLS = ['started', 'startHours', 'answered', 'answerHours', 'onTime', 'decisions', 'decisionHours', 'approved', 'returns', 'sent', 'sendHours', 'deadlineChanges', 'reopened', 'overdueNow'];

/**
 * Team performance (design row 6 C): heatmap table, cells coloured by target or thresholds (value + icon, never colour
 * alone); tabs "Routings" (X16) and "Letters" (feature 10). Rows open the person's page; totals include confidential work; no list names a record the viewer isn't assigned to.
 */
@Component({
  selector: 'lawms-team-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, MatButtonModule, MatTooltipModule, IconComponent, AvatarComponent, KpiAwayComponent, KpiRateComponent, ExportMenuComponent, PeriodPickerComponent, PerformanceTabsComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ t('performance.teamTitle') }}</h1><p>{{ t('performance.teamSubtitle') }}</p></div>
      <div class="acts">
        <button mat-stroked-button type="button" (click)="targets()" data-testid="perf-targets"><lawms-icon name="flag" [size]="16" class="gap" />{{ t('kpi.targets.button') }}</button>
        <lawms-kpi-export [excel]="excel" />
      </div>
    </div>
    <lawms-performance-tabs />
    <lawms-period-picker [value]="period()" (changed)="setPeriod($event)" />
    <nav class="sub" role="tablist">
      <button type="button" role="tab" [class.on]="tab() === 'tasks'" [attr.aria-selected]="tab() === 'tasks'" (click)="tab.set('tasks')">{{ t('performance.tabTasks') }}</button>
      <button type="button" role="tab" [class.on]="tab() === 'routings'" [attr.aria-selected]="tab() === 'routings'" (click)="openRoutings()" data-testid="perf-tab-routings">{{ t('performance.tabRoutings') }}</button>
      <button type="button" role="tab" [class.on]="tab() === 'letters'" [attr.aria-selected]="tab() === 'letters'" (click)="openLetters()" data-testid="perf-tab-letters">{{ t('performance.tabLetters') }}</button>
    </nav>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (tab() === 'tasks') {
      @if (data(); as d) {
        <section class="lawms-card box">
          <p class="legend"><span><i class="k good"></i>{{ t('performance.legendGood', { n: defs()?.goodRatePercent ?? 85 }) }}</span>
            <span><i class="k warn"></i>{{ t('performance.legendWarn') }}</span><span><i class="k low"></i>{{ t('performance.legendLow', { n: defs()?.warnRatePercent ?? 70 }) }}</span>
            <span><i class="k na"></i>{{ t('performance.legendFew') }}</span></p>
          <div class="scroll">
            <table class="heat" data-testid="team-table">
              <thead><tr><th class="sticky">{{ t('workload.col.person') }}</th>@for (c of cols; track c) { <th>{{ name(c) }}</th> }</tr></thead>
              <tbody>
                @for (r of d.rows; track r.person.user.id) {
                  <tr class="click" (click)="openPerson(r.person)" (keydown.enter)="openPerson(r.person)" tabindex="0" data-testid="team-row" [attr.data-user]="r.person.user.id">
                    <td class="sticky"><span class="who"><lawms-avatar [userId]="r.person.user.id" [name]="pname(r.person)" [gender]="r.person.user.gender" [photoVersion]="r.person.user.photoVersion" [size]="32" [decorative]="true" />
                      <span class="nm"><span>{{ pname(r.person) }}</span><small>{{ language.pick(r.person.jobTitleAr, r.person.jobTitleEn) }}</small></span>
                      @if (!r.person.available) { <lawms-kpi-away [until]="r.person.awayUntil" /> }</span></td>
                    @for (c of cells(r.person.user.id); track c.code) {
                      <td [class]="'cell t-' + (c.few ? 'na' : c.tone)" [matTooltip]="cellTip(c)" [attr.data-kpi]="c.code">{{ c.value === null ? '—' : c.text }}</td>
                    }
                  </tr>
                } @empty { <tr><td [attr.colspan]="cols.length + 1" class="muted">{{ t('performance.noPeople') }}</td></tr> }
              </tbody>
              @if (d.rows.length) {
                <tfoot><tr><th class="sticky">{{ t('performance.teamMedian') }}</th>@for (c of cols; track c) { <td class="med">{{ median(c) }}</td> }</tr></tfoot>
              }
            </table>
          </div>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    } @else if (tab() === 'letters') {
      @if (letters(); as lr) {
        <section class="lawms-card box">
          <p class="muted hint">{{ t('performance.lt.hint') }}</p>
          <div class="scroll">
            <table class="tbl" data-testid="letter-report">
              <thead><tr><th class="sticky">{{ t('workload.col.person') }}</th>@for (c of LETTER_COLS; track c) { <th>{{ t('performance.lt.' + c) }}</th> }</tr></thead>
              <tbody>
                @for (r of lr.rows; track r.person!.user.id) {
                  <tr><td class="sticky"><span class="who"><lawms-avatar [userId]="r.person!.user.id" [name]="pname(r.person!)" [gender]="r.person!.user.gender" [photoVersion]="r.person!.user.photoVersion" [size]="30" [decorative]="true" /><span>{{ pname(r.person!) }}</span></span></td>
                    <ng-container *ngTemplateOutlet="letterCells; context: { $implicit: r }" /></tr>
                } @empty { <tr><td [attr.colspan]="LETTER_COLS.length + 1" class="muted">{{ t('performance.noPeople') }}</td></tr> }
              </tbody>
              @if (lr.rows.length) { <tfoot><tr class="total"><th class="sticky">{{ t('performance.lt.team') }}</th><ng-container *ngTemplateOutlet="letterCells; context: { $implicit: lr.team }" /></tr></tfoot> }
            </table>
          </div>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
      <ng-template #letterCells let-r>
        @for (c of letterCellsOf(r); track $index) { <td [class.red]="c.late">{{ c.text }}</td> }
      </ng-template>
    } @else {
      @if (routings(); as rr) {
        <section class="lawms-card box">
          <div class="scroll">
            <table class="tbl" data-testid="routing-report">
              <thead><tr><th class="sticky">{{ t('workload.col.person') }}</th><th>{{ t('performance.rt.answered') }}</th><th>{{ t('performance.rt.ack') }}</th><th>{{ t('performance.rt.response') }}</th>
                <th>{{ t('performance.rt.onTime') }}</th><th>{{ t('performance.rt.returned') }}</th><th>{{ t('performance.rt.open') }}</th><th>{{ t('performance.rt.overdue') }}</th></tr></thead>
              <tbody>
                @for (r of rr.rows; track r.person.user.id) {
                  <tr><td class="sticky"><span class="who"><lawms-avatar [userId]="r.person.user.id" [name]="pname(r.person)" [gender]="r.person.user.gender" [photoVersion]="r.person.user.photoVersion" [size]="30" [decorative]="true" /><span>{{ pname(r.person) }}</span></span></td>
                    <td>{{ r.answered }}</td><td>{{ hours(r.acknowledgeHours.median) }}</td><td>{{ hours(r.responseHours.median) }}</td>
                    <td><lawms-kpi-rate [rate]="r.onTimeRate" [tone]="rateTone(r.onTimeRate.value)" /></td><td><lawms-kpi-rate [rate]="r.returnedRate" tone="neutral" /></td>
                    <td>{{ r.openNow }}</td><td [class.red]="r.overdueNow > 0">{{ r.overdueNow }}</td></tr>
                } @empty { <tr><td colspan="8" class="muted">{{ t('performance.noPeople') }}</td></tr> }
              </tbody>
            </table>
          </div>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; } .gap { margin-inline-end: 6px; }
    .sub { display: flex; gap: 22px; border-bottom: 1px solid var(--lawms-line); }
    .sub button { border: 0; background: none; font: inherit; padding: 8px 2px; color: var(--lawms-muted); cursor: pointer; border-bottom: 3px solid transparent; }
    .sub button.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
    .box { padding: 14px 20px; display: flex; flex-direction: column; gap: 10px; }
    .scroll { overflow-x: auto; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; margin: 0; font-size: 12.5px; color: var(--lawms-muted); }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .k { width: 14px; height: 14px; border-radius: 4px; display: inline-block; }
    .k.good { background: #e3f4ea; } .k.warn { background: #feebdb; } .k.low { background: var(--lawms-red-text); } .k.na { background: #f1f3f7; }
    .heat { width: 100%; border-collapse: separate; border-spacing: 4px; font-size: 14px; }
    .heat th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 8px; white-space: nowrap; }
    .heat td { padding: 0 8px; height: 56px; border-radius: 6px; }
    .cell { text-align: center; font-weight: 700; min-width: 90px; }
    .t-good { background: #e3f4ea; color: var(--lawms-green-text); } .t-warn { background: #feebdb; color: var(--lawms-orange-text); }
    .t-low { background: var(--lawms-red-text); color: #fff; } .t-na { background: #f3f5f9; color: var(--lawms-muted); font-weight: 500; } .t-neutral { background: #fff; color: #1d2433; }
    .med { text-align: center; color: var(--lawms-muted); font-weight: 700; }
    .sticky { position: sticky; inset-inline-start: 0; background: #fff; z-index: 1; }
    .who { display: flex; align-items: center; gap: 10px; min-width: 220px; }
    .nm { display: flex; flex-direction: column; line-height: 1.35; } .nm small { color: var(--lawms-muted); font-size: 12.5px; }
    .click { cursor: pointer; } .click:focus-visible { outline: 3px solid var(--lawms-orange); }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 10px; border-bottom: 1px solid var(--lawms-line); white-space: nowrap; }
    .tbl td { padding: 10px; border-bottom: 1px solid var(--lawms-line); }
    .red { color: var(--lawms-red-text); font-weight: 700; }
    .muted { color: var(--lawms-muted); } .hint { margin: 0; font-size: 13px; } .total td, .total th { font-weight: 700; color: #1d2433; border-bottom: 0; }
  `,
})
export class TeamPerformanceComponent {
  private readonly api = inject(KpiApi);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  private readonly params = toSignal(inject(ActivatedRoute).queryParams, { initialValue: {} as Record<string, string> });
  protected readonly defs = signal<KpiDefinitions | null>(null);
  protected readonly period = computed(() => periodFromParams(this.params(), this.defs()?.defaultPeriod));
  protected readonly data = signal<PerformanceTeam | null>(null);
  protected readonly routings = signal<RoutingReport | null>(null);
  protected readonly letters = signal<LetterReport | null>(null);
  protected readonly LETTER_COLS = LETTER_COLS;
  protected readonly tab = signal<'tasks' | 'routings' | 'letters'>('tasks');
  protected readonly error = signal('');
  protected readonly cols = COLS;

  constructor() {
    firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined);
    effect(() => { void this.load(this.period()); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected name(code: string): string { return kpiName(code, this.defs(), (a, e) => this.language.pick(a, e)); }
  protected pname(p: KpiPerson): string { return this.language.pick(p.user.fullNameAr, p.user.fullNameEn); }
  protected hours(v: number | null): string { return v === null ? '—' : this.t('kpi.unit.hours', { n: num(v, this.language.lang()) }); }
  protected rateTone(v: number | null) { return toneOf(v, this.defs()?.kpis.find((k) => k.code === 'routing_on_time'), this.defs()); }
  private readonly cellMap = computed(() => {
    const m = new Map<string, KpiCell[]>();
    for (const r of this.data()?.rows ?? []) m.set(r.person.user.id, COLS.map((c) => kpiCell(c, r.kpis, this.defs(), this.language.lang(), (k, p) => this.t(k, p))));
    return m;
  });
  protected cells(id: string): KpiCell[] { return this.cellMap().get(id) ?? []; }
  protected cellTip(c: KpiCell): string { return c.value === null ? this.t('kpi.noRecords') : c.few ? this.t('kpi.fewRecords', { n: c.base ?? 0 }) : c.base !== null ? this.t('kpi.basedOn', { n: c.base }) : ''; }
  protected median(code: string): string {
    const v = this.data()?.teamMedians[code];
    return v === undefined ? '—' : formatKpi(this.defs()?.kpis.find((k) => k.code === code), v, this.language.lang(), (k, p) => this.t(k, p));
  }

  protected readonly excel = () => this.api.export('performance/team', periodParams(this.period(), new HttpParams()), this.language.lang());
  protected setPeriod(p: PeriodQuery): void { this.routings.set(null); this.letters.set(null); void this.router.navigate([], { queryParams: periodToParams(p), queryParamsHandling: 'merge', replaceUrl: true }); if (this.tab() === 'routings') this.openRoutings(); if (this.tab() === 'letters') this.openLetters(); }
  protected openPerson(p: KpiPerson): void { void this.router.navigate(['/performance', p.user.id], { queryParamsHandling: 'preserve' }); }
  protected targets(): void {
    this.panel.open({ component: TargetsEditorComponent, title: 'kpi.targets.title', fullPageUrl: ['/admin/configuration'], onClose: () => void this.load(this.period()) });
  }
  protected openRoutings(): void {
    this.tab.set('routings');
    if (this.routings()) return;
    firstValueFrom(this.api.teamRoutings(this.period())).then((r) => this.routings.set(r)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected openLetters(): void {
    this.tab.set('letters');
    if (this.letters()) return;
    firstValueFrom(this.api.teamLetters(this.period())).then((r) => this.letters.set(r)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }
  /** One text per column of LETTER_COLS. */
  protected letterCellsOf(r: LetterReportRow): { text: string; late?: boolean }[] {
    const n = (v: number) => ({ text: num(v, this.language.lang()) });
    const h = (v: number | null) => ({ text: this.hours(v) });
    return [n(r.started), h(r.startHours.median), n(r.answered), h(r.answerHours.median), { text: r.onTimeRate.value === null ? '—' : `${num(r.onTimeRate.value, this.language.lang())}%` },
      n(r.decisions), h(r.decisionHours.median), n(r.approved), n(r.returns), n(r.sent), h(r.sendHours.median), n(r.deadlineChanges), n(r.reopened),
      { ...n(r.overdueNow), late: r.overdueNow > 0 }];
  }

  private async load(p: PeriodQuery): Promise<void> {
    try {
      this.data.set(await firstValueFrom(this.api.team(p)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
