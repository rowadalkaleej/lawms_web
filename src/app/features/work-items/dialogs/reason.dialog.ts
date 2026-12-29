import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface ReasonDialogData {
  /** Translation keys. */
  title: string;
  confirm: string;
  label?: string;
  body?: string;
  /** Required text (hold, cancel, reopen, reject, remove a file); optional for archive or a note. */
  required?: boolean;
  danger?: boolean;
  max?: number;
  /** Shortest accepted text when it is required (3 when left out). */
  min?: number;
  /** Does the call; an error stays in the dialog. */
  run: (text: string | null) => Promise<unknown>;
}

/** One text field and a confirm button: hold, cancel, reopen, reject a closure, archive, request an update. */
@Component({
  selector: 'lawms-wi-reason-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ data.title | t }}</h2>
    <mat-dialog-content>
      @if (data.body) { <p class="body">{{ data.body | t }}</p> }
      <mat-form-field appearance="outline">
        <mat-label>{{ (data.label ?? 'workItems.fields.reason') | t }}@if (!data.required) { ({{ 'common.optional' | t }})}</mat-label>
        <textarea matInput rows="3" [ngModel]="text()" (ngModelChange)="text.set($event)" [attr.maxlength]="data.max ?? 1000" cdkFocusInitial data-testid="reason-input"></textarea>
        <mat-hint align="end">{{ text().length }} / {{ data.max ?? 1000 }}</mat-hint>
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [class.danger]="data.danger" [disabled]="busy() || (data.required && text().trim().length < (data.min ?? 3))" (click)="ok()" data-testid="reason-confirm">{{ data.confirm | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `.body { margin: 0 0 12px; line-height: 1.7; } .danger { --mat-button-filled-container-color: var(--lawms-red-text); } mat-form-field { width: 100%; }`,
})
export class ReasonDialogComponent {
  protected readonly data = inject<ReasonDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReasonDialogComponent, boolean>);
  private readonly language = inject(LanguageService);
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.data.run(this.text().trim() || null);
      this.ref.close(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
