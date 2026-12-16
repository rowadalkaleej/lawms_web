import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal } from '@angular/core';
import { MatRadioModule } from '@angular/material/radio';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { KpiApi } from '../data/kpi.api';
import { KpiHistoryChoice, KpiHistoryCount } from '../data/kpi.models';

/**
 * Q8 (owner's decision): when deleting a work item or task, the manager keeps its KPI history (preselected) or removes
 * it. The counts say how many KPI records and people it touches.
 */
@Component({
  selector: 'lawms-kpi-history-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatRadioModule],
  template: `
    <fieldset class="box" data-testid="kpi-history">
      <legend>{{ language.t('kpi.history.title') }}</legend>
      @if (count(); as c) { <p class="hint">{{ language.t('kpi.history.count', { facts: c.facts, people: c.people }) }}</p> }
      <mat-radio-group [value]="choice()" (change)="choice.set($event.value)">
        <mat-radio-button value="keep" data-testid="kpi-history-keep">{{ language.t('kpi.history.keep') }}</mat-radio-button>
        <mat-radio-button value="remove" data-testid="kpi-history-remove">{{ language.t('kpi.history.remove') }}</mat-radio-button>
      </mat-radio-group>
      <p class="hint">{{ language.t(choice() === 'keep' ? 'kpi.history.keepHint' : 'kpi.history.removeHint') }}</p>
    </fieldset>
  `,
  styles: `
    .box { border: 1px solid var(--lawms-line); border-radius: 14px; padding: 10px 14px; margin: 0 0 14px; }
    legend { font-weight: 700; font-size: 14px; padding: 0 6px; }
    mat-radio-group { display: flex; flex-direction: column; }
    .hint { color: var(--lawms-muted); font-size: 12.5px; margin: 4px 0; line-height: 1.6; }
  `,
})
export class KpiHistoryChoiceComponent {
  readonly workItemId = input<string | null>(null);
  readonly taskId = input<string | null>(null);
  readonly choice = model<KpiHistoryChoice>('keep');
  private readonly api = inject(KpiApi);
  protected readonly language = inject(LanguageService);
  protected readonly count = signal<KpiHistoryCount | null>(null);

  constructor() {
    effect(() => {
      const w = this.workItemId();
      const t = this.taskId();
      if (!w && !t) return;
      firstValueFrom(this.api.historyCount(w ? { workItemId: w } : { taskId: t! })).then((c) => this.count.set(c)).catch(() => this.count.set(null));
    });
  }
}
