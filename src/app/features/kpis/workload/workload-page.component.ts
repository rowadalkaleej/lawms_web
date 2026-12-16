import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatShortDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { KpiApi } from '../data/kpi.api';
import { KpiPerson, WorkloadForecast, WorkloadRow, WorkloadTeam } from '../data/kpi.models';
import { KpiAwayComponent, LoadBarComponent, LoadChipComponent } from '../shared/kpi-chips';
import { ExportMenuComponent } from '../shared/export-menu.component';
import { PersonWorkloadComponent } from './person-workload.component';

type SortKey = 'load' | 'name' | 'overdue' | 'open';

/**
 * Team workload (design row 2 A): dense table with the stacked complexity bar and capacity line, "away" rows greyed;
 * tab "Next 4 weeks" (row 12 A, X8). A row opens the person's workload in the side panel (row 3 A).
 */
@Component({
  selector: 'lawms-workload-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatTooltipModule, AvatarComponent, LoadBarComponent, LoadChipComponent, KpiAwayComponent, ExportMenuComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ t('workload.title') }}</h1><p>{{ t('workload.subtitle') }}</p></div>
      <lawms-kpi-export [excel]="excel" />
    </div>
    <nav class="tabs" role="tablist">
      <button type="button" role="tab" [class.on]="tab() === 'now'" [attr.aria-selected]="tab() === 'now'" (click)="tab.set('now')" data-testid="wl-tab-now">{{ t('workload.tabNow') }}</button>
      <button type="button" role="tab" [class.on]="tab() === 'forecast'" [attr.aria-selected]="tab() === 'forecast'" (click)="openForecast()" data-testid="wl-tab-forecast">{{ t('workload.tabForecast') }}</button>
    </nav>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (tab() === 'now') {
      @if (team(); as tm) {
        <section class="lawms-card box">
          <div class="scroll">
            <table class="tbl" data-testid="workload-table">
              <thead><tr>
                <th class="sticky"><button type="button" class="sort" (click)="sortBy('name')">{{ t('workload.col.person') }}</button></th>
                <th><button type="button" class="sort" (click)="sortBy('open')">{{ t('workload.col.open') }}</button></th>
                <th>{{ t('workload.col.mix') }}</th>
                <th><button type="button" class="sort" (click)="sortBy('load')">{{ t('workload.col.points') }}</button></th>
                <th>{{ t('workload.col.level') }}</th>
                <th><button type="button" class="sort" (click)="sortBy('overdue')">{{ t('workload.col.overdue') }}</button></th>
                <th>{{ t('workload.col.dueSoon') }}</th><th>{{ t('workload.col.items') }}</th><th>{{ t('workload.col.reviews') }}</th><th>{{ t('workload.col.routings') }}</th>
              </tr></thead>
              <tbody>
                @for (r of rows(); track r.person.user.id) {
                  <tr class="click" [class.away]="!r.person.available" (click)="open(r.person)" (keydown.enter)="open(r.person)" tabindex="0" data-testid="workload-row" [attr.data-user]="r.person.user.id">
                    <td class="sticky"><span class="who">
                      <lawms-avatar [userId]="r.person.user.id" [name]="name(r.person)" [gender]="r.person.user.gender" [photoVersion]="r.person.user.photoVersion" [size]="34" [decorative]="true" />
                      <span class="nm"><span>{{ name(r.person) }}</span><small>{{ title(r.person) }}</small></span>
                      @if (!r.person.available) { <lawms-kpi-away [until]="r.person.awayUntil" /> }
                    </span></td>
                    <td class="c">{{ r.openTasks.total }}</td>
                    <td><lawms-load-bar [counts]="r.openTasks" [capacity]="r.capacity" /></td>
                    <td class="c pts"><strong>{{ r.loadPoints }}</strong> / {{ r.capacity }}@if (r.capacity !== tm.capacityPoints) { <span class="cap" [matTooltip]="t('workload.customCapacity')">*</span> }</td>
                    <td><lawms-load-chip [level]="r.loadLevel" [percent]="r.loadPercent" /></td>
                    <td class="c" [class.red]="r.overdue > 0">{{ r.overdue }}</td>
                    <td class="c">{{ r.dueSoon }}</td><td class="c">{{ r.ownedItems }}</td><td class="c">{{ r.pendingReviews }}</td><td class="c">{{ r.pendingRoutings }}</td>
                  </tr>
                } @empty { <tr><td colspan="10" class="muted">{{ t('workload.empty') }}</td></tr> }
              </tbody>
            </table>
          </div>
          <p class="legend"><span>{{ t('workload.legendPoints') }}</span>
            <span><i class="k s1"></i>{{ t('tasks.complexity.simple') }}</span><span><i class="k s2"></i>{{ t('tasks.complexity.moderate') }}</span>
            <span><i class="k s3"></i>{{ t('tasks.complexity.complex') }}</span><span><i class="k cap"></i>{{ t('workload.legendCapacity', { n: tm.capacityPoints }) }}</span></p>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    } @else {
      @if (forecast(); as f) {
        <section class="lawms-card box">
          <p class="muted">{{ t('workload.forecastHint') }}</p>
          <div class="scroll">
            <table class="tbl fc" data-testid="forecast-table">
              <thead><tr><th class="sticky">{{ t('workload.col.person') }}</th>
                @for (w of f.weekStarts; track w) { <th class="c">{{ weekLabel(w) }}</th> }
                <th class="c">{{ t('workload.overduePoints') }}</th><th class="c">{{ t('workload.undated') }}</th></tr></thead>
              <tbody>
                @for (r of f.rows; track r.person.user.id) {
                  <tr><td class="sticky"><span class="who"><lawms-avatar [userId]="r.person.user.id" [name]="name(r.person)" [gender]="r.person.user.gender" [photoVersion]="r.person.user.photoVersion" [size]="30" [decorative]="true" />
                    <span class="nm"><span>{{ name(r.person) }}</span><small>{{ title(r.person) }}</small></span></span></td>
                    @for (c of r.weeks; track c.weekStart) {
                      <td class="c"><span class="cell" [class]="'cell l-' + c.level" [matTooltip]="t('workload.forecastCell', { points: c.points, capacity: c.capacity })">{{ c.points }}</span></td>
                    }
                    <td class="c" [class.red]="r.overduePoints > 0">{{ r.overduePoints }}</td><td class="c">{{ r.undatedPoints }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @else if (!error()) { <p class="muted">{{ t('common.loading') }}</p> }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .tabs { display: flex; gap: 22px; border-bottom: 1px solid var(--lawms-line); }
    .tabs button { border: 0; background: none; font: inherit; padding: 10px 2px; color: var(--lawms-muted); cursor: pointer; border-bottom: 3px solid transparent; }
    .tabs button.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
    .box { padding: 16px 20px; display: flex; flex-direction: column; gap: 10px; }
    .scroll { overflow-x: auto; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 10px; border-bottom: 1px solid var(--lawms-line); white-space: nowrap; }
    .tbl td { padding: 10px; border-bottom: 1px solid var(--lawms-line); }
    .sticky { position: sticky; inset-inline-start: 0; background: #fff; z-index: 1; }
    .sort { border: 0; background: none; font: inherit; color: inherit; cursor: pointer; padding: 0; }
    .c { text-align: center; }
    .who { display: flex; align-items: center; gap: 10px; min-width: 220px; }
    .nm { display: flex; flex-direction: column; line-height: 1.35; }
    .nm small { color: var(--lawms-muted); font-size: 12.5px; }
    .click { cursor: pointer; } .click:hover td { background: #f6f8fc; }
    .click:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: -3px; }
    .away td { opacity: .7; }
    .pts { white-space: nowrap; }
    .cap { color: var(--lawms-orange-text); font-weight: 700; margin-inline-start: 2px; }
    .red { color: var(--lawms-red-text); font-weight: 700; }
    .muted { color: var(--lawms-muted); margin: 0; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; margin: 0; font-size: 12.5px; color: var(--lawms-muted); align-items: center; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .k { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
    .k.s1 { background: #9cc3ee; } .k.s2 { background: #4f7fd0; } .k.s3 { background: var(--lawms-navy); } .k.cap { width: 3px; height: 14px; background: var(--lawms-orange); }
    .cell { display: block; border-radius: 8px; padding: 8px 0; font-weight: 700; min-width: 64px; }
    .l-light { background: #e3f4ea; color: var(--lawms-green-text); } .l-moderate { background: #feebdb; color: var(--lawms-orange-text); } .l-high { background: var(--lawms-red-text); color: #fff; }
  `,
})
export class WorkloadPageComponent {
  private readonly api = inject(KpiApi);
  private readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly team = signal<WorkloadTeam | null>(null);
  protected readonly forecast = signal<WorkloadForecast | null>(null);
  protected readonly error = signal('');
  protected readonly tab = signal<'now' | 'forecast'>('now');
  protected readonly sort = signal<SortKey>('load');

  constructor() {
    void this.load();
    const tick = setInterval(() => { if (document.visibilityState === 'visible') void this.load(true); }, 120_000);
    const focus = () => void this.load(true);
    window.addEventListener('focus', focus);
    inject(DestroyRef).onDestroy(() => { clearInterval(tick); window.removeEventListener('focus', focus); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected name(p: KpiPerson): string { return this.language.pick(p.user.fullNameAr, p.user.fullNameEn); }
  protected title(p: KpiPerson): string { return this.language.pick(p.jobTitleAr, p.jobTitleEn); }
  protected weekLabel(w: string): string { return formatShortDate(w, this.language.lang()); }
  protected sortBy(k: SortKey): void { this.sort.set(k); }

  protected readonly rows = computed<WorkloadRow[]>(() => {
    const rows = [...(this.team()?.rows ?? [])];
    const k = this.sort();
    const by: Record<SortKey, (a: WorkloadRow, b: WorkloadRow) => number> = {
      load: (a, b) => b.loadPercent - a.loadPercent,
      open: (a, b) => b.openTasks.total - a.openTasks.total,
      overdue: (a, b) => b.overdue - a.overdue,
      name: (a, b) => this.name(a.person).localeCompare(this.name(b.person), this.language.lang()),
    };
    return rows.sort(by[k]);
  });

  protected readonly excel = () => this.api.export('workload', new HttpParams(), this.language.lang());

  protected open(p: KpiPerson): void {
    this.panel.open({
      component: PersonWorkloadComponent, inputs: { userId: p.user.id, inPanel: true }, title: 'workload.personTitle',
      fullPageUrl: ['/workload', p.user.id], onClose: () => void this.load(true),
    });
  }

  protected openForecast(): void {
    this.tab.set('forecast');
    if (this.forecast()) return;
    firstValueFrom(this.api.forecast(4)).then((f) => this.forecast.set(f)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  /** Called by the person panel after a redistribution. */
  async load(quiet = false): Promise<void> {
    try {
      this.team.set(await firstValueFrom(this.api.workload()));
      if (!quiet) this.error.set('');
    } catch (e) {
      if (!quiet) this.error.set(errorMessage(this.language, e));
    }
  }
}
