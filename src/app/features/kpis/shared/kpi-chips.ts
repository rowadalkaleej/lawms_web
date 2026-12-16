import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { KpiRate, LoadLevel } from '../data/kpi.models';
import { Tone, loadSegments, percent } from './kpi-format';

/**
 * A rate with its colour (06-frontend §3): "N/A" with a tooltip when there is nothing to count, a dot and
 * "Based on n records" when the base is small. Colour is never the only signal: good / warn / low carry an icon.
 */
@Component({
  selector: 'lawms-kpi-rate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTooltipModule, IconComponent],
  template: `
    @if (rate()?.value === null || rate()?.value === undefined) {
      <span class="rate na" [matTooltip]="language.t('kpi.noRecords')" data-testid="kpi-rate" data-tone="na">{{ language.t('kpi.na') }}</span>
    } @else {
      <span class="rate" [class]="'rate t-' + tone()" [matTooltip]="tip()" data-testid="kpi-rate" [attr.data-tone]="tone()">
        @if (tone() === 'good') { <lawms-icon name="check" [size]="12" /> } @else if (tone() === 'low') { <lawms-icon name="alert" [size]="12" /> }
        @else if (tone() === 'warn') { <lawms-icon name="info" [size]="12" /> }
        <span class="ltr-num">{{ text() }}</span>@if (rate()!.fewRecords) { <span class="few" aria-hidden="true">•</span> }
      </span>
    }
  `,
  styles: `
    .rate { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; border-radius: 8px; padding: 2px 8px; font-size: 13.5px; white-space: nowrap; }
    .t-good { background: #e3f4ea; color: var(--lawms-green-text); }
    .t-warn { background: #feebdb; color: var(--lawms-orange-text); }
    .t-low { background: #fde4e4; color: var(--lawms-red-text); }
    .t-neutral { background: #eef1f6; color: #2a3346; }
    .na { color: var(--lawms-muted); background: #f3f5f9; font-weight: 500; }
    .few { color: var(--lawms-orange); font-size: 16px; line-height: 0; }
  `,
})
export class KpiRateComponent {
  readonly rate = input<KpiRate | null>(null);
  readonly tone = input<Tone>('neutral');
  protected readonly language = inject(LanguageService);
  protected readonly text = computed(() => percent(this.rate()?.value, this.language.lang()));
  protected readonly tip = computed(() => {
    const r = this.rate();
    return r?.fewRecords ? this.language.t('kpi.fewRecords', { n: r.base }) : this.language.t('kpi.basedOn', { n: r?.base ?? 0 });
  });
}

/** Light / moderate / high with the percent of capacity; tooltip "Counts all of the person's work" (Q10). */
@Component({
  selector: 'lawms-load-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTooltipModule],
  template: `<span class="lc" [class]="'lc l-' + level()" [matTooltip]="language.t('workload.loadTip', { percent: percent() })" data-testid="load-chip" [attr.data-level]="level()">{{ language.t('workload.level.' + level()) }}</span>`,
  styles: `
    .lc { display: inline-flex; align-items: center; border-radius: 999px; padding: 2px 10px; font-size: 12.5px; font-weight: 700; white-space: nowrap; }
    .l-light { background: #e3f4ea; color: var(--lawms-green-text); }
    .l-moderate { background: #feebdb; color: var(--lawms-orange-text); }
    .l-high { background: var(--lawms-red-text); color: #fff; }
  `,
})
export class LoadChipComponent {
  readonly level = input.required<LoadLevel>();
  readonly percent = input(0);
  protected readonly language = inject(LanguageService);
}

/** Stacked bar of load points by complexity with the capacity line (row 2 A). Numbers are in the accessible label. */
@Component({
  selector: 'lawms-load-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="bar" role="img" [attr.aria-label]="label()" [style.width.px]="width()">
      @for (s of segments(); track s.key) {
        @if (s.points) { <span class="seg" [class]="'seg s-' + s.key" [style.width.%]="share(s.points)"></span> }
      }
      <span class="cap" [style.inset-inline-start.%]="capAt()"></span>
    </span>
  `,
  styles: `
    :host { display: inline-flex; }
    .bar { position: relative; display: flex; height: 12px; border-radius: 6px; background: #eef1f6; overflow: visible; }
    .seg { height: 100%; }
    .seg:first-child { border-start-start-radius: 6px; border-end-start-radius: 6px; }
    .s-simple { background: #9cc3ee; }
    .s-moderate { background: #4f7fd0; }
    .s-complex { background: var(--lawms-navy); }
    .cap { position: absolute; top: -4px; bottom: -4px; width: 3px; border-radius: 2px; background: var(--lawms-orange); }
  `,
})
export class LoadBarComponent {
  readonly counts = input.required<{ simple: number; moderate: number; complex: number }>();
  readonly capacity = input(20);
  readonly width = input(180);
  private readonly language = inject(LanguageService);
  protected readonly segments = computed(() => loadSegments(this.counts()));
  private readonly total = computed(() => this.segments().reduce((s, x) => s + x.points, 0));
  /** The scale: capacity takes 2/3 of the bar so overload stays visible. */
  private readonly scale = computed(() => Math.max(this.total(), Math.round(this.capacity() * 1.5), 1));
  protected share(points: number): number { return (points / this.scale()) * 100; }
  protected readonly capAt = computed(() => Math.min(99, (this.capacity() / this.scale()) * 100));
  protected readonly label = computed(() => {
    const c = this.counts();
    return this.language.t('workload.barLabel', { simple: c.simple, moderate: c.moderate, complex: c.complex, points: this.total(), capacity: this.capacity() });
  });
}

/** A percent ring (row 5 B): the value in the middle, the label under it. */
@Component({
  selector: 'lawms-kpi-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 120 120" role="img" [attr.aria-label]="label() + ': ' + text()">
      <circle cx="60" cy="60" r="50" class="track" />
      @if (value() !== null) {
        <circle cx="60" cy="60" r="50" class="arc" [class]="'arc t-' + tone()" [attr.stroke-dasharray]="dash()" transform="rotate(-90 60 60)" />
      }
      <text x="60" y="68" text-anchor="middle" class="val">{{ text() }}</text>
    </svg>
  `,
  styles: `
    :host { display: inline-flex; }
    .track { fill: none; stroke: #eef1f6; stroke-width: 10; }
    .arc { fill: none; stroke-width: 10; stroke-linecap: round; }
    .t-good { stroke: var(--lawms-green); } .t-warn { stroke: var(--lawms-orange); } .t-low { stroke: var(--lawms-red-text); } .t-neutral, .t-na { stroke: var(--lawms-navy); }
    .val { font-size: 24px; font-weight: 800; fill: #1d2433; direction: ltr; }
  `,
})
export class KpiRingComponent {
  readonly value = input<number | null>(null);
  readonly tone = input<Tone>('neutral');
  readonly size = input(110);
  readonly label = input('');
  readonly text = input('');
  protected readonly dash = computed(() => {
    const c = 2 * Math.PI * 50;
    const v = Math.max(0, Math.min(100, this.value() ?? 0));
    return `${(v / 100) * c} ${c}`;
  });
}

/** Availability shown on KPI rows: "Away until 22 Dec" (F03). */
@Component({
  selector: 'lawms-kpi-away',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="away">{{ text() }}</span>`,
  styles: `.away { font-size: 12px; background: #f1f3f7; color: var(--lawms-muted); border-radius: 999px; padding: 2px 10px; white-space: nowrap; }`,
})
export class KpiAwayComponent {
  readonly until = input<string | null>(null);
  private readonly language = inject(LanguageService);
  protected readonly text = computed(() => {
    const u = this.until();
    if (!u) return this.language.t('availability.away');
    const d = new Intl.DateTimeFormat(this.language.lang() === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${u}T00:00:00`));
    return this.language.t('kpi.awayUntil', { date: d });
  });
}

export type LoadLevelValue = LoadLevel;
