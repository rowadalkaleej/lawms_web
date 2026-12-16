import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatShortDate } from '../../../core/util/format';
import { KpiApi, periodParams } from '../data/kpi.api';
import { PerformanceRecord, PeriodQuery } from '../data/kpi.models';
import { num } from '../shared/kpi-format';
import { ExportMenuComponent } from '../shared/export-menu.component';

/**
 * The records behind a number (design row 7 A drawer): only records the viewer may see (rule V), newest first, with
 * the outcome ("on time", "late by 2 days"). Records the viewer cannot open show "—" for the reference.
 */
@Component({
  selector: 'lawms-kpi-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, ExportMenuComponent],
  template: `
    <div class="top"><h3>{{ title() }} @if (total() !== null) { ({{ total() }}) }</h3><lawms-kpi-export [excel]="excel" /></div>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    <ul class="list" data-testid="kpi-records">
      @for (r of rows(); track $index) {
        <li>
          <span class="ref ltr">@if (r.link) { <a [routerLink]="r.link">{{ r.reference }}</a> } @else { {{ r.reference ?? '—' }} }</span>
          <span class="tt">{{ r.title ?? t('performance.hiddenRecord') }}</span>
          <span class="dt">{{ day(r.occurredOn) }}</span>
          <span class="oc" [class.ok]="r.onTime === true" [class.late]="r.onTime === false">{{ outcome(r) }}</span>
        </li>
      } @empty { @if (!loading()) { <li class="muted">{{ t('performance.noRecords') }}</li> } }
    </ul>
    @if (rows().length < (total() ?? 0)) { <button mat-button type="button" (click)="more()" [disabled]="loading()">{{ t('performance.more') }}</button> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    h3 { margin: 0; font-size: 17px; color: #1d2433; }
    .list { list-style: none; margin: 0; padding: 0; }
    li { display: grid; grid-template-columns: 130px 1fr auto auto; gap: 10px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--lawms-line); font-size: 13.5px; }
    .ref { color: var(--lawms-muted); } .ref a { color: var(--lawms-navy); }
    .dt { color: var(--lawms-muted); white-space: nowrap; }
    .oc { white-space: nowrap; } .ok { color: var(--lawms-green-text); } .late { color: var(--lawms-red-text); }
    .muted { color: var(--lawms-muted); display: block; }
    @media (max-width: 600px) { li { grid-template-columns: 1fr auto; } .ref { grid-column: 1 / -1; } }
  `,
})
export class RecordsComponent {
  readonly userId = input.required<string>();
  readonly kpi = input.required<string>();
  readonly period = input.required<PeriodQuery>();
  readonly title = input('');
  private readonly api = inject(KpiApi);
  protected readonly language = inject(LanguageService);
  protected readonly rows = signal<PerformanceRecord[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private page = 1;

  constructor() {
    effect(() => { this.page = 1; this.rows.set([]); void this.load(this.userId(), this.kpi(), this.period()); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected day(v: string): string { return formatShortDate(v, this.language.lang()); }
  protected outcome(r: PerformanceRecord): string {
    if (r.onTime === true) return this.t('performance.onTime');
    if (r.onTime === false) return this.t('performance.late');
    if (r.value !== null && r.value !== undefined) return num(r.value, this.language.lang());
    return r.outcome ? (this.language.has(`performance.outcome.${r.outcome}`) ? this.t(`performance.outcome.${r.outcome}`) : r.outcome) : '';
  }
  protected readonly excel = () => this.api.export(`performance/${this.userId()}/records`, periodParams(this.period(), new HttpParams()).set('kpi', this.kpi()), this.language.lang());

  protected more(): void { this.page++; void this.load(this.userId(), this.kpi(), this.period()); }

  private async load(userId: string, kpi: string, period: PeriodQuery): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.records(userId, kpi, period, this.page));
      this.rows.update((x) => [...x, ...r.items]);
      this.total.set(r.totalCount);
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}
