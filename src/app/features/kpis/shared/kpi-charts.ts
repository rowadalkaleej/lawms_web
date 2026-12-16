import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { num } from './kpi-format';

export interface Series { key: string; label: string; values: (number | null)[]; tone: 'navy' | 'light' | 'orange'; }

/**
 * Line chart in plain SVG (no chart library, 06-frontend §1): one or two series over months, an optional
 * target line (X3). Time runs right to left in Arabic. A visually hidden table carries the numbers for screen readers.
 */
@Component({
  selector: 'lawms-trend-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend" aria-hidden="true">
      @for (s of series(); track s.key) { <span><i [class]="'k-' + s.tone"></i>{{ s.label }}</span> }
      @if (target() !== null) { <span><i class="k-target"></i>{{ language.t('kpi.target') }}</span> }
    </div>
    <div class="wrap">
    @for (g of grid(); track g.y) { <span class="tick" aria-hidden="true" [class.end]="rtl()" [style.top.%]="(g.y / H) * 100">{{ g.label }}</span> }
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" class="plot" aria-hidden="true">
      @for (g of grid(); track g.y) {
        <line [attr.x1]="rtl() ? 8 : PAD" [attr.x2]="rtl() ? W - PAD : W - 8" [attr.y1]="g.y" [attr.y2]="g.y" class="grid" />
      }
      @if (targetY() !== null) { <line [attr.x1]="rtl() ? 8 : PAD" [attr.x2]="rtl() ? W - PAD : W - 8" [attr.y1]="targetY()" [attr.y2]="targetY()" class="target" /> }
      @for (s of paths(); track s.key) {
        <path [attr.d]="s.d" [class]="'line l-' + s.tone" />
        @for (p of s.points; track $index) {
          <path [attr.d]="'M' + p.x + ' ' + p.y + 'l0 0'" [class]="'dot l-' + s.tone" />
          <path [attr.d]="'M' + p.x + ' ' + p.y + 'l0 0'" class="dot-in" />
        }
      }
    </svg>
    </div>
    <div class="axis" aria-hidden="true">
      @for (l of labels(); track $index) { <span>{{ l }}</span> }
    </div>
    <table class="visually-hidden">
      <caption>{{ caption() }}</caption>
      <thead><tr><th scope="col">{{ language.t('kpi.month') }}</th>@for (s of series(); track s.key) { <th scope="col">{{ s.label }}</th> }</tr></thead>
      <tbody>@for (l of labels(); track $index; let i = $index) { <tr><th scope="row">{{ l }}</th>@for (s of series(); track s.key) { <td>{{ fmt(s.values[i]) }}</td> }</tr> }</tbody>
    </table>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .legend { display: flex; gap: 14px; font-size: 12.5px; color: var(--lawms-muted); flex-wrap: wrap; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend i { width: 16px; height: 3px; border-radius: 2px; display: inline-block; }
    .k-navy { background: var(--lawms-navy); } .k-light { background: #8fb4e8; } .k-orange { background: var(--lawms-orange); }
    .k-target { background: repeating-linear-gradient(90deg, var(--lawms-orange) 0 4px, transparent 4px 7px); }
    .plot { width: 100%; height: 200px; overflow: visible; }
    .grid { stroke: #e9edf4; stroke-width: 1; }
    .target { stroke: var(--lawms-orange); stroke-width: 1.5; stroke-dasharray: 5 4; }
    .wrap { position: relative; }
    .tick.end { left: auto; right: 0; }
    .tick { position: absolute; left: 0; transform: translateY(-50%); font-size: 11px; color: var(--lawms-muted); direction: ltr; line-height: 1; }
    .line { fill: none; stroke-width: 2.5; vector-effect: non-scaling-stroke; }
    .dot { fill: none; stroke-width: 10; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .dot-in { fill: none; stroke: #fff; stroke-width: 5; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .l-navy { stroke: var(--lawms-navy); } .l-light { stroke: #8fb4e8; } .l-orange { stroke: var(--lawms-orange); }
    .axis { display: flex; justify-content: space-between; font-size: 12px; color: var(--lawms-muted); padding-inline: 34px 4px; }
  `,
})
export class TrendChartComponent {
  readonly labels = input<string[]>([]);
  readonly series = input<Series[]>([]);
  readonly target = input<number | null>(null);
  readonly caption = input('');
  protected readonly language = inject(LanguageService);
  protected readonly W = 600;
  protected readonly H = 200;
  protected readonly PAD = 34;
  protected readonly rtl = computed(() => this.language.isRtl());
  private readonly max = computed(() => {
    const all = this.series().flatMap((s) => s.values).filter((v): v is number => v !== null);
    const m = Math.max(1, ...all, this.target() ?? 0);
    const step = niceStep(m / 3);
    return Math.ceil(m / step) * step;
  });
  protected readonly grid = computed(() => {
    const m = this.max();
    return [0, 1, 2, 3].map((i) => ({ y: this.y((m / 3) * i), label: num((m / 3) * i, this.language.lang(), 0) }));
  });
  protected readonly targetY = computed(() => (this.target() === null ? null : this.y(this.target()!)));
  protected readonly paths = computed(() => this.series().map((s) => {
    const pts = s.values.map((v, i) => (v === null ? null : { x: this.x(i, s.values.length), y: this.y(v) })).filter((p): p is { x: number; y: number } => !!p);
    return { key: s.key, tone: s.tone, points: pts, d: pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ') };
  }));
  private x(i: number, n: number): number {
    const left = this.PAD + 8;
    const right = this.W - 16;
    const t = n <= 1 ? 0.5 : i / (n - 1);
    const v = left + (right - left) * t;
    return this.rtl() ? this.W - v : v;
  }
  private y(v: number): number { return this.H - 14 - (v / this.max()) * (this.H - 28); }
  protected fmt(v: number | null): string { return num(v, this.language.lang()); }
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Horizontal bars with the value at the end (dashboard "Active items by category"). */
@Component({
  selector: 'lawms-hbars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="bars">
      @for (r of rows(); track r.label) {
        <li><span class="lb">{{ r.label }}</span><span class="tr"><span class="fill" [style.width.%]="(r.value / max()) * 100"></span></span><span class="v">{{ r.value }}</span></li>
      } @empty { <li class="muted">{{ empty() }}</li> }
    </ul>
  `,
  styles: `
    .bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
    li { display: grid; grid-template-columns: minmax(90px, 30%) 1fr 32px; align-items: center; gap: 12px; font-size: 14px; }
    .tr { height: 10px; background: #eef1f6; border-radius: 6px; overflow: hidden; }
    .fill { display: block; height: 100%; background: var(--lawms-navy); border-radius: 6px; }
    .v { font-weight: 700; text-align: end; }
    .muted { color: var(--lawms-muted); display: block; }
  `,
})
export class HBarsComponent {
  readonly rows = input<{ label: string; value: number }[]>([]);
  readonly empty = input('');
  protected readonly max = computed(() => Math.max(1, ...this.rows().map((r) => r.value)));
}
