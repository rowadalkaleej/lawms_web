import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { KpiApi } from '../data/kpi.api';
import { KpiDefinitions, OverviewKpis } from '../data/kpi.models';
import { LoadChipComponent } from '../shared/kpi-chips';
import { percent, toneOf } from '../shared/kpi-format';

const AR_PLURAL = new Intl.PluralRules('ar');

/** Overview page (X7, design row 16 A): a welcome line and a row of my KPI cards; team viewers also get 3 team tiles. */
@Component({
  selector: 'lawms-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, IconComponent, LoadChipComponent],
  template: `
    <div class="lawms-page-head"><div><h1>{{ t('pages.welcome', { name: firstName() }) }}</h1><p>{{ t('overview.subtitle') }}</p></div></div>
    @if (data(); as d) {
      <section class="cards" data-testid="overview-kpis">
        <a class="lawms-card card" routerLink="/performance" data-testid="ov-load">
          <span class="ic"><lawms-icon name="gauge" [size]="20" /></span>
          <span class="tx"><span class="lb">{{ t('overview.myLoad') }}</span><strong>{{ d.load.loadPoints }} / {{ d.load.capacity }}</strong>
            <lawms-load-chip [level]="d.load.loadLevel" [percent]="d.load.loadPercent" /></span>
        </a>
        @if (dueSoonDays(); as n) {
          <a class="lawms-card card" routerLink="/tasks" [queryParams]="{ dueWithin: n }" data-testid="ov-due"><ng-container [ngTemplateOutlet]="dueBody" /></a>
        } @else {
          <div class="lawms-card card" data-testid="ov-due"><ng-container [ngTemplateOutlet]="dueBody" /></div>
        }
        <ng-template #dueBody>
          <span class="ic"><lawms-icon name="calendar" [size]="20" /></span>
          <span class="tx"><span class="lb">{{ t('overview.dueSoon') }}</span><strong>{{ d.dueSoon }}</strong>@if (dueSoonDays(); as n) { <small>{{ nextDays(n) }}</small> }</span>
        </ng-template>
        <a class="lawms-card card" routerLink="/performance" data-testid="ov-ontime">
          <span class="ic" [class]="'ic t-' + tone()"><lawms-icon name="clock" [size]="20" /></span>
          <span class="tx"><span class="lb">{{ t('overview.onTime') }}</span><strong>{{ rate() }}</strong>
            <small>{{ d.onTimeTarget !== null ? t('overview.target', { v: d.onTimeTarget }) : t('overview.last90') }}</small></span>
        </a>
        <a class="lawms-card card" routerLink="/inbox" [queryParams]="{ tab: 'reviews' }" data-testid="ov-reviews">
          <span class="ic"><lawms-icon name="flag" [size]="20" /></span>
          <span class="tx"><span class="lb">{{ t('overview.reviews') }}</span><strong>{{ d.reviewsWaiting }}</strong></span>
        </a>
        @if (d.myReportsInPreparation !== null && d.myReportsInPreparation !== undefined) {
          <a class="lawms-card card" routerLink="/reports" data-testid="ov-reports">
            <span class="ic"><lawms-icon name="report" [size]="20" /></span>
            <span class="tx"><span class="lb">{{ t('overview.reportsInPreparation') }}</span><strong>{{ d.myReportsInPreparation }}</strong></span>
          </a>
        }
      </section>
      @if (d.team; as tm) {
        <h2 class="sub">{{ t('overview.team') }}</h2>
        <section class="cards" data-testid="overview-team">
          <a class="lawms-card card" routerLink="/workload"><span class="ic t-low"><lawms-icon name="users" [size]="20" /></span><span class="tx"><span class="lb">{{ t('overview.overloaded') }}</span><strong>{{ tm.overloaded }}</strong></span></a>
          @if (canOpenAllTasks()) {
            <a class="lawms-card card" routerLink="/tasks" [queryParams]="{ scope: 'all', overdue: true }" data-testid="ov-overdue"><ng-container [ngTemplateOutlet]="overdueBody" /></a>
          } @else {
            <div class="lawms-card card" data-testid="ov-overdue"><ng-container [ngTemplateOutlet]="overdueBody" /></div>
          }
          <a class="lawms-card card" routerLink="/dashboard"><span class="ic"><lawms-icon name="flag" [size]="20" /></span><span class="tx"><span class="lb">{{ t('overview.teamReviews') }}</span><strong>{{ tm.reviewsWaiting }}</strong></span></a>
        </section>
        <ng-template #overdueBody>
          <span class="ic t-low"><lawms-icon name="alert" [size]="20" /></span><span class="tx"><span class="lb">{{ t('overview.overdue') }}</span><strong>{{ tm.overdueTotal }}</strong></span>
        </ng-template>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
    .card { display: flex; gap: 12px; align-items: center; padding: 14px 16px; text-decoration: none; color: inherit; border: 1px solid transparent; }
    a.card:hover { border-color: #b8c4dd; } a.card:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
    .ic { width: 44px; height: 44px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; background: var(--lawms-tint); color: var(--lawms-navy); flex: 0 0 44px; }
    .t-good { background: #e3f4ea; color: var(--lawms-green-text); } .t-warn { background: #feebdb; color: var(--lawms-orange-text); } .t-low { background: #fde4e4; color: var(--lawms-red-text); }
    .tx { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
    .lb { font-size: 13px; color: var(--lawms-muted); } .tx strong { font-size: 24px; color: #1d2433; } .tx small { font-size: 12px; color: var(--lawms-muted); }
    .sub { margin: 6px 0 0; font-size: 17px; color: var(--lawms-navy); }
  `,
})
export class OverviewKpisComponent {
  private readonly api = inject(KpiApi);
  private readonly auth = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly data = signal<OverviewKpis | null>(null);
  private readonly defs = signal<KpiDefinitions | null>(null);

  /** The list route needs tasks.read, and the API refuses scope=all without tasks.read_all. */
  protected readonly canOpenAllTasks = computed(() => this.auth.hasAll([P.tasks.read, P.tasks.readAll]));
  /** The window behind the "due soon" number; unknown until the definitions are there. */
  protected readonly dueSoonDays = computed(() => this.defs()?.dueSoonDays);

  constructor() {
    firstValueFrom(this.api.overview()).then((d) => this.data.set(d)).catch(() => undefined);
    firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined);
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  /** One key per Arabic plural category, in both languages. */
  protected nextDays(n: number): string { return this.t('overview.nextDays.' + AR_PLURAL.select(n), { n }); }
  protected readonly firstName = computed(() => { const u = this.auth.user(); return u ? this.language.pick(u.firstNameAr, u.firstNameEn) : ''; });
  protected readonly rate = computed(() => percent(this.data()?.onTimeRate.value, this.language.lang()));
  protected readonly tone = computed(() => toneOf(this.data()?.onTimeRate.value, this.defs()?.kpis.find((k) => k.code === 'on_time_rate'), this.defs()));
}
