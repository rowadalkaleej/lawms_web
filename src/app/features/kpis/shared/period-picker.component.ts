import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { provideNativeDateAdapter } from '@angular/material/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { PeriodQuery } from '../data/kpi.models';

/** Shown as chips; the rest of the presets stay in the API for links (06-frontend §3). */
export const PERIOD_CHIPS = ['last_30', 'last_90', 'this_year', 'custom'] as const;

export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Reads the period from query params (`?preset=last_90` or `?from&to`), falling back to the default. */
export function periodFromParams(params: Record<string, string | undefined>, fallback = 'last_90'): PeriodQuery {
  if (params['from'] && params['to']) return { preset: 'custom', from: params['from'], to: params['to'] };
  return { preset: params['preset'] || fallback };
}

export function periodToParams(q: PeriodQuery): Record<string, string | null> {
  return q.preset === 'custom' ? { preset: null, from: q.from ?? null, to: q.to ?? null } : { preset: q.preset, from: null, to: null };
}

/** Period chips + custom range (row 1 A): the choice goes to the URL so links and the back button keep it. */
@Component({
  selector: 'lawms-period-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideNativeDateAdapter()],
  imports: [FormsModule, MatButtonModule, MatDatepickerModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="chips" role="radiogroup" [attr.aria-label]="language.t('kpi.period')">
      @for (p of chips; track p) {
        <button type="button" role="radio" class="chip" [class.on]="value().preset === p" [attr.aria-checked]="value().preset === p" (click)="pick(p)" [attr.data-testid]="'period-' + p">
          {{ language.t('kpi.periods.' + p) }}</button>
      }
    </div>
    @if (value().preset === 'custom' || custom()) {
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="range">
        <mat-label>{{ language.t('kpi.customRange') }}</mat-label>
        <mat-date-range-input [rangePicker]="rp" [min]="min" [max]="today">
          <input matStartDate [ngModel]="start()" (ngModelChange)="start.set($event)" data-testid="period-from" />
          <input matEndDate [ngModel]="end()" (ngModelChange)="end.set($event); apply()" data-testid="period-to" />
        </mat-date-range-input>
        <mat-datepicker-toggle matIconSuffix [for]="rp" />
        <mat-date-range-picker #rp />
      </mat-form-field>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip { height: 38px; padding: 0 16px; border-radius: 999px; border: 1px solid #b8c4dd; background: #fff; color: var(--lawms-navy); font: inherit; font-size: 14px; cursor: pointer; }
    .chip.on { background: var(--lawms-navy); border-color: var(--lawms-navy); color: #fff; font-weight: 700; }
    .chip:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
    .range { width: 260px; }
  `,
})
export class PeriodPickerComponent {
  readonly value = input.required<PeriodQuery>();
  readonly changed = output<PeriodQuery>();
  protected readonly language = inject(LanguageService);
  protected readonly chips = PERIOD_CHIPS;
  protected readonly custom = signal(false);
  protected readonly start = signal<Date | null>(null);
  protected readonly end = signal<Date | null>(null);
  protected readonly today = new Date();
  protected readonly min = new Date(2020, 0, 1);
  protected readonly isCustom = computed(() => this.value().preset === 'custom');

  protected pick(p: string): void {
    if (p === 'custom') { this.custom.set(true); return; }
    this.custom.set(false);
    this.changed.emit({ preset: p });
  }

  protected apply(): void {
    const s = this.start();
    const e = this.end();
    if (s && e && s <= e) this.changed.emit({ preset: 'custom', from: isoDay(s), to: isoDay(e) });
  }
}
