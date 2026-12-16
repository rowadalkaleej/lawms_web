import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { KpiApi } from '../data/kpi.api';
import { KpiDefinitions } from '../data/kpi.models';
import { formatKpi } from './kpi-rows';

/** "How these are calculated" (06-frontend §1): every KPI with its definition, target and the colour rules. */
@Component({
  selector: 'lawms-kpi-definitions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (defs(); as d) {
      <p class="muted">{{ t('kpi.definitionsIntro', { good: d.goodRatePercent, warn: d.warnRatePercent, min: d.minRecords }) }}</p>
      @for (g of groups(); track g.key) {
        <h4>{{ t('kpi.groups.' + g.key) }}</h4>
        <dl>
          @for (k of g.items; track k.code) {
            <div class="it" [class.off]="!k.available">
              <dt>{{ language.pick(k.nameAr, k.nameEn) }}@if (k.target !== null) { <span class="tg">{{ t('kpi.targetIs', { v: target(k.unit, k.target) }) }}</span> }</dt>
              <dd>{{ language.pick(k.definitionAr, k.definitionEn) }}@if (!k.available) { <em>{{ t('kpi.notAvailable') }}</em> }</dd>
            </div>
          }
        </dl>
      }
    } @else { <p class="muted">{{ t('common.loading') }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .muted { color: var(--lawms-muted); font-size: 13.5px; line-height: 1.7; margin: 0; }
    h4 { margin: 10px 0 0; color: var(--lawms-navy); font-size: 15px; }
    dl { margin: 0; display: flex; flex-direction: column; gap: 10px; }
    .it { border-bottom: 1px solid var(--lawms-line); padding-bottom: 8px; }
    .it.off { opacity: .6; }
    dt { font-weight: 700; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    dd { margin: 4px 0 0; font-size: 13.5px; line-height: 1.7; color: #2a3346; }
    dd em { display: block; color: var(--lawms-muted); font-size: 12.5px; }
    .tg { font-size: 12px; font-weight: 500; background: #feebdb; color: var(--lawms-orange-text); border-radius: 999px; padding: 1px 8px; }
  `,
})
export class KpiDefinitionsComponent {
  private readonly api = inject(KpiApi);
  protected readonly language = inject(LanguageService);
  protected readonly defs = signal<KpiDefinitions | null>(null);

  constructor() { firstValueFrom(this.api.definitions()).then((d) => this.defs.set(d)).catch(() => undefined); }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected target(unit: string, v: number): string { return formatKpi({ unit } as never, v, this.language.lang(), (k, p) => this.t(k, p)); }
  protected readonly groups = computed(() => {
    const out: { key: string; items: KpiDefinitions['kpis'] }[] = [];
    for (const k of this.defs()?.kpis ?? []) {
      let g = out.find((x) => x.key === k.group);
      if (!g) { g = { key: k.group, items: [] }; out.push(g); }
      g.items.push(k);
    }
    return out;
  });
}
