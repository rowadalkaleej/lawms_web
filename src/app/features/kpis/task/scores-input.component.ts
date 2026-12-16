import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { CRITERIA, Criterion, EvaluationScores, KpiOption } from '../data/kpi.models';

/** Five criteria, each a segmented 1–5 control (design row 8 B). Read-only shows the same control without buttons. */
@Component({
  selector: 'lawms-scores-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (c of criteria; track c) {
      <div class="row">
        <span class="lb" [id]="'sc-' + uid + c">{{ label(c) }}</span>
        <div class="seg" role="radiogroup" [attr.aria-labelledby]="'sc-' + uid + c">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <button type="button" role="radio" [class.on]="value()?.[c] === n" [attr.aria-checked]="value()?.[c] === n" [disabled]="readonly()"
              (click)="set(c, n)" [attr.data-testid]="'score-' + c + '-' + n">{{ n }}</button>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .lb { font-size: 14px; }
    .seg { display: inline-flex; border: 1px solid #b8c4dd; border-radius: 10px; overflow: hidden; direction: ltr; }
    .seg button { width: 38px; height: 34px; border: 0; border-inline-start: 1px solid #dfe5ef; background: #fff; font: inherit; cursor: pointer; color: var(--lawms-navy); }
    .seg button:first-child { border-inline-start: 0; }
    .seg button.on { background: var(--lawms-navy); color: #fff; font-weight: 700; }
    .seg button:disabled { cursor: default; }
    .seg button:disabled:not(.on) { color: #9aa3b5; }
    .seg button:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: -3px; }
  `,
})
export class ScoresInputComponent {
  readonly value = model<Partial<EvaluationScores> | null>(null);
  readonly readonly = input(false);
  readonly options = input<KpiOption[]>([]);
  private readonly language = inject(LanguageService);
  protected readonly criteria = CRITERIA;
  protected readonly uid = Math.random().toString(36).slice(2, 7);
  protected label(c: Criterion): string { const o = this.options().find((x) => x.value === c); return o ? this.language.pick(o.labelAr, o.labelEn) : this.language.t('evaluation.criteria.' + c); }
  protected set(c: Criterion, n: number): void { if (!this.readonly()) this.value.set({ ...(this.value() ?? {}), [c]: n }); }
}

export function complete(v: Partial<EvaluationScores> | null): v is EvaluationScores {
  return !!v && CRITERIA.every((c) => typeof v[c] === 'number' && v[c]! >= 1 && v[c]! <= 5);
}
