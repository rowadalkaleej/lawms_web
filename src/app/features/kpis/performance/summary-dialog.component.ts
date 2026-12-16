import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LanguageService } from '../../../core/i18n/language.service';

/** X14: the comment typed when generating a performance summary. Nothing is stored; the comment only goes on the printout. */
@Component({
  selector: 'lawms-summary-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ language.t('performance.summary.title') }}</h2>
    <mat-dialog-content>
      <p class="hint">{{ language.t('performance.summary.hint') }}</p>
      <mat-form-field appearance="outline" class="full"><mat-label>{{ language.t('performance.summary.comment') }}</mat-label>
        <textarea matInput rows="4" maxlength="2000" [ngModel]="comment()" (ngModelChange)="comment.set($event)" data-testid="summary-comment"></textarea></mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ language.t('common.cancel') }}</button>
      <button mat-flat-button type="button" (click)="ref.close(comment())" data-testid="summary-print">{{ language.t('performance.summary.print') }}</button>
    </mat-dialog-actions>
  `,
  styles: `.hint { color: var(--lawms-muted); font-size: 13.5px; line-height: 1.7; margin: 0 0 10px; } .full { width: 100%; }`,
})
export class SummaryDialogComponent {
  protected readonly language = inject(LanguageService);
  protected readonly ref = inject(MatDialogRef<SummaryDialogComponent, string>);
  protected readonly comment = signal('');
}
