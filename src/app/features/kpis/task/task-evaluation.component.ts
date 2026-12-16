import { FormsModule } from '@angular/forms';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { personName } from '../../work-items/shared/chips';
import { KpiApi } from '../data/kpi.api';
import { KpiOption, TaskEvaluation } from '../data/kpi.models';
import { num } from '../shared/kpi-format';
import { EvaluationDialogComponent } from './evaluation-dialog.component';
import { ScoresInputComponent } from './scores-input.component';

/**
 * Quality of a done task (Q22, X13; design row 15 B): tabs "Self" and "Evaluator". Each side is blind until the other is
 * done (Q41): the API leaves out what the caller may not see yet, and this shows "hidden until …".
 */
@Component({
  selector: 'lawms-task-evaluation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, IconComponent, ScoresInputComponent],
  template: `
    @if (ev(); as e) {
      <nav class="tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'evaluator'" [attr.aria-selected]="tab() === 'evaluator'" (click)="tab.set('evaluator')" data-testid="eval-tab-evaluator">{{ t('evaluation.tabEvaluator') }}</button>
        <button type="button" role="tab" [class.on]="tab() === 'self'" [attr.aria-selected]="tab() === 'self'" (click)="tab.set('self')" data-testid="eval-tab-self">{{ t('evaluation.tabSelf') }}</button>
      </nav>
      @if (tab() === 'evaluator') {
        @if (e.evaluation; as s) {
          <p class="meta">{{ t('evaluation.by', { name: name(e.evaluator), date: day(s.atUtc) }) }} · {{ t('evaluation.average') }} <strong data-testid="eval-avg">{{ avg(s.average) }}</strong></p>
          <lawms-scores-input [value]="s" [readonly]="true" [options]="criteria()" />
          @if (s.note) { <p class="note">{{ s.note }}</p> }
        } @else if (e.hasEvaluation) { <p class="muted" data-testid="eval-hidden">{{ t('evaluation.hiddenUntilSelf', { date: e.selfAssessUntil ? day(e.selfAssessUntil) : '' }) }}</p> }
        @else { <p class="muted">{{ t('evaluation.none') }}</p> }
        <div class="acts">
          @if (e.canEvaluate || e.canEdit) { <button mat-stroked-button type="button" (click)="open(false)" data-testid="eval-open"><lawms-icon name="edit" [size]="15" class="gap" />{{ t(e.evaluation ? 'evaluation.edit' : 'evaluation.evaluate') }}</button> }
          @if (e.canRemove && !removing()) { <button mat-button type="button" (click)="removing.set(true)" data-testid="eval-remove">{{ t('evaluation.remove') }}</button> }
        </div>
        @if (removing()) {
          <div class="rm" data-testid="eval-remove-form">
            <input class="in" maxlength="1000" [placeholder]="t('evaluation.removeReason')" [ngModel]="removeReason()" (ngModelChange)="removeReason.set($event)" data-testid="eval-remove-reason" />
            <button mat-button type="button" (click)="removing.set(false)">{{ t('common.cancel') }}</button>
            <button mat-flat-button type="button" [disabled]="busy() || removeReason().trim().length < 3" (click)="remove()" data-testid="eval-remove-confirm">{{ t('evaluation.remove') }}</button>
          </div>
        }
      } @else {
        @if (e.self; as s) {
          <p class="meta">{{ t('evaluation.selfAt', { date: day(s.atUtc) }) }} · {{ t('evaluation.average') }} <strong>{{ avg(s.average) }}</strong></p>
          <lawms-scores-input [value]="s" [readonly]="true" [options]="criteria()" />
          @if (s.note) { <p class="note">{{ s.note }}</p> }
        } @else if (e.hasSelf) { <p class="muted">{{ t('evaluation.selfHidden') }}</p> }
        @else { <p class="muted">{{ e.canAssessSelf ? t('evaluation.selfInvite', { date: e.selfAssessUntil ? day(e.selfAssessUntil) : '' }) : t('evaluation.selfNone') }}</p> }
        @if (e.canAssessSelf) { <div class="acts"><button mat-flat-button type="button" (click)="open(true)" data-testid="self-open">{{ t('evaluation.selfButton') }}</button></div> }
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .rm { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .rm .in { flex: 1; min-width: 200px; border: 1px solid var(--lawms-line); border-radius: 10px; padding: 8px 10px; font: inherit; }
    .tabs { display: flex; gap: 18px; border-bottom: 1px solid var(--lawms-line); }
    .tabs button { border: 0; background: none; font: inherit; padding: 6px 2px; color: var(--lawms-muted); cursor: pointer; border-bottom: 3px solid transparent; }
    .tabs button.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
    .meta { margin: 0; font-size: 13px; color: var(--lawms-muted); } .meta strong { color: #1d2433; }
    .note { margin: 0; font-size: 13.5px; background: #f6f8fc; border-radius: 10px; padding: 8px 10px; }
    .muted { color: var(--lawms-muted); margin: 0; font-size: 13.5px; }
    .acts { display: flex; gap: 8px; justify-content: flex-end; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class TaskEvaluationComponent {
  readonly taskId = input.required<string>();
  readonly reference = input('');
  readonly criteria = input<KpiOption[]>([]);
  private readonly api = inject(KpiApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly ev = signal<TaskEvaluation | null>(null);
  protected readonly tab = signal<'evaluator' | 'self'>('evaluator');

  constructor() {
    effect(() => { void this.load(this.taskId()); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected name(u: Parameters<typeof personName>[1]): string { return personName(this.language, u); }
  protected day(v: string): string { return formatDate(v.length === 10 ? `${v}T00:00:00` : v, this.language.lang()); }
  protected avg(v: number): string { return num(v, this.language.lang(), 1); }
  protected readonly visible = computed(() => !!this.ev());

  protected async open(self: boolean): Promise<void> {
    const current = this.ev();
    if (!current) return;
    const r = await firstValueFrom(this.dialog.open(EvaluationDialogComponent, {
      width: '520px', data: { taskId: this.taskId(), reference: this.reference(), current, criteria: this.criteria(), self },
    }).afterClosed());
    if (r) { this.ev.set(r); this.tab.set(self ? 'self' : 'evaluator'); }
  }

  protected readonly removing = signal(false);
  protected readonly removeReason = signal('');
  protected readonly busy = signal(false);

  /** Removal needs a reason (audited; the API asks for one unless it is the evaluator's own recent evaluation). */
  protected async remove(): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.removeEvaluation(this.taskId(), this.removeReason().trim()));
      this.removing.set(false);
      this.removeReason.set('');
      await this.load(this.taskId());
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    try {
      const e = await firstValueFrom(this.api.evaluation(id));
      this.ev.set(e);
      if (e.canAssessSelf && !e.evaluation) this.tab.set('self');
    } catch {
      this.ev.set(null);
    }
  }
}
