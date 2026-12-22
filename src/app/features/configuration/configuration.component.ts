import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTabsModule } from '@angular/material/tabs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LookupsStore } from '../../core/lookups/lookups.store';
import { LookupListCardComponent } from './lookup-list-card.component';
import { WorkItemSettingsComponent } from './work-item-settings.component';
import { InboxSettingsComponent } from './inbox-settings.component';
import { ReportSettingsComponent } from './report-settings.component';
import { KpiSettingsComponent } from '../kpis/settings/kpi-settings.component';

/** Configuration lists (06-frontend §3.4): a card per list, and the fixed system values read-only. */
@Component({
  selector: 'lawms-configuration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTabsModule, MatSlideToggleModule, TranslatePipe, LookupListCardComponent, WorkItemSettingsComponent, InboxSettingsComponent, KpiSettingsComponent, ReportSettingsComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ 'configuration.title' | t }}</h1><p>{{ 'configuration.subtitle' | t }}</p></div>
    </div>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    <mat-tab-group mat-stretch-tabs="false" animationDuration="0ms">
      <mat-tab [label]="'configuration.tabLists' | t">
        <div class="bar">
          <p class="muted">{{ 'configuration.listsHint' | t }}</p>
          <mat-slide-toggle [checked]="showInactive()" (change)="showInactive.set($event.checked)" data-testid="lv-show-inactive">{{ 'jobTitles.showInactive' | t }}</mat-slide-toggle>
        </div>
        <div class="grid">
          @for (m of store.bundle()?.listsMeta ?? []; track m.key) {
            <lawms-lookup-list-card [meta]="m" [showInactive]="showInactive()" (changed)="refresh()" />
          }
        </div>
      </mat-tab>
      <mat-tab [label]="'configuration.tabSystem' | t">
        <p class="muted pad">{{ 'configuration.systemHint' | t }}</p>
        <div class="grid">
          @for (key of systemKeys(); track key) {
            <section class="lawms-card sys" [attr.data-system]="key">
              <h2>{{ systemName(key) }}</h2>
              <ul>
                @for (v of store.system()[key]; track v.code) {
                  <li><span class="dot" [style.background]="v.color || 'transparent'" [class.empty]="!v.color"></span>
                    <span>{{ language.pick(v.nameAr, v.nameEn) }}</span><span class="code ltr">{{ v.code }}</span></li>
                }
              </ul>
            </section>
          }
        </div>
      </mat-tab>
      <mat-tab [label]="'configuration.tabWorkItems' | t">
        <ng-template matTabContent><lawms-work-item-settings /></ng-template>
      </mat-tab>
      <mat-tab [label]="'configuration.tabInbox' | t">
        <ng-template matTabContent><lawms-inbox-settings /></ng-template>
      </mat-tab>
      <mat-tab [label]="'configuration.tabKpis' | t">
        <ng-template matTabContent><lawms-kpi-settings /></ng-template>
      </mat-tab>
      <mat-tab [label]="'configuration.tabReports' | t">
        <ng-template matTabContent><lawms-report-settings /></ng-template>
      </mat-tab>
    </mat-tab-group>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin: 14px 0; }
    .muted { color: var(--lawms-muted); font-size: 14px; margin: 0; }
    .pad { margin: 14px 0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; align-items: start; }
    .sys { padding: 16px 18px; }
    .sys h2 { margin: 0 0 10px; font-size: 17px; color: var(--lawms-navy); }
    .sys ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .sys li { display: flex; align-items: center; gap: 8px; font-size: 14px; }
    .dot { width: 12px; height: 12px; border-radius: 4px; flex: 0 0 12px; }
    .dot.empty { border: 1px dashed var(--lawms-line); }
    .code { margin-inline-start: auto; font-size: 12px; color: var(--lawms-muted); }
    @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class ConfigurationComponent {
  protected readonly store = inject(LookupsStore);
  protected readonly language = inject(LanguageService);
  protected readonly showInactive = signal(false);
  protected readonly error = signal('');

  constructor() {
    this.store.refresh().catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected systemKeys(): string[] { return Object.keys(this.store.system()); }
  protected systemName(key: string): string {
    const k = `configuration.system.${key}`;
    return this.language.has(k) ? this.language.t(k) : key;
  }

  protected refresh(): void {
    void this.store.refresh().catch(() => undefined);
  }
}
