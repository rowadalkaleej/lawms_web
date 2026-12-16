import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { CRITERIA, EvaluationScores, KpiOption, TaskEvaluation } from '../data/kpi.models';
import { KpiApi } from '../data/kpi.api';
import { num } from '../shared/kpi-format';
import { ScoresInputComponent, complete } from './scores-input.component';

export interface EvaluationDialogData { taskId: string; reference: string; current: TaskEvaluation; criteria: KpiOption[]; self: boolean; }

/** Rate a done task (design row 8 B): segmented 1–5 per criterion, the average, a note. `self` = the assignee's own rating (X13). */
@Component({
  selector: 'lawms-evaluation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, ScoresInputComponent],
  template: `
    <h2 mat-dialog-title>{{ t(data.self ? 'evaluation.selfTitle' : 'evaluation.title') }} <small class="ltr">{{ data.reference }}</small></h2>
    <mat-dialog-content>
      @if (data.self) { <p class="hint">{{ t('evaluation.selfHint') }}</p> }
      <lawms-scores-input [(value)]="scores" [options]="data.criteria" />
      <p class="avg">{{ t('evaluation.average') }}: <strong data-testid="eval-average">{{ average() }}</strong></p>
      <mat-form-field appearance="outline" class="full"><mat-label>{{ t('evaluation.note') }}</mat-label>
        <textarea matInput rows="2" maxlength="1000" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="eval-note"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ t('common.cancel') }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !ready()" (click)="save()" data-testid="eval-save">{{ t('evaluation.save') }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    h2 small { font-size: 13px; color: var(--lawms-muted); font-weight: 400; margin-inline-start: 6px; }
    .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0 0 10px; }
    .avg { margin: 14px 0 6px; } .full { width: 100%; }
  `,
})
export class EvaluationDialogComponent {
  protected readonly data = inject<EvaluationDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<EvaluationDialogComponent, TaskEvaluation>);
  private readonly api = inject(KpiApi);
  private readonly language = inject(LanguageService);
  private readonly existing = this.data.self ? this.data.current.self : this.data.current.evaluation;
  protected readonly scores = signal<Partial<EvaluationScores> | null>(this.existing ? { ...this.existing } : null);
  protected readonly note = signal(this.existing?.note ?? '');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly ready = computed(() => complete(this.scores()));
  protected readonly average = computed(() => {
    const s = this.scores();
    if (!complete(s)) return '—';
    return num(CRITERIA.reduce((a, c) => a + s[c], 0) / CRITERIA.length, this.language.lang(), 1);
  });

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }

  protected async save(): Promise<void> {
    const s = this.scores();
    if (!complete(s)) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const body = { ...s, note: this.note().trim() || null };
      this.ref.close(await firstValueFrom(this.data.self ? this.api.assessSelf(this.data.taskId, body) : this.api.evaluate(this.data.taskId, body)));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
