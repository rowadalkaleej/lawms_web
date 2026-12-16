import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemsApi } from '../data/work-items.api';
import { CloseWorkItemResponse, PersonOption, WorkItemDetail } from '../data/work-item.models';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';

export interface CloseDialogData { item: WorkItemDetail; needsApproval: boolean; }

/**
 * Close a work item (design row 5 A). With one-stage approval and no "close without approval" permission,
 * the owner picks an approver and the item goes to "in review"; otherwise it closes at once.
 */
@Component({
  selector: 'lawms-wi-close-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'workItems.close.title' | t }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.fields.outcome' | t }}</mat-label>
        <textarea matInput rows="4" maxlength="4000" [ngModel]="outcome()" (ngModelChange)="outcome.set($event)" cdkFocusInitial data-testid="close-outcome"></textarea>
        <mat-hint>{{ 'workItems.close.outcomeHint' | t }}</mat-hint>
      </mat-form-field>
      @if (needsException()) {
        <mat-form-field appearance="outline">
          <mat-label>{{ 'workItems.close.exception' | t }}</mat-label>
          <textarea matInput rows="2" maxlength="1000" [ngModel]="exception()" (ngModelChange)="exception.set($event)" data-testid="close-exception"></textarea>
        </mat-form-field>
      }
      @if (data.needsApproval) {
        <p class="note"><lawms-icon name="info" [size]="16" />{{ 'workItems.close.needsApproval' | t }}</p>
        <lawms-wi-person-picker [max]="1" label="workItems.close.approver" [selected]="approver()" (selectedChange)="approver.set($event)" [source]="approvers" testId="close-approver" />
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="!valid() || busy()" (click)="ok()" data-testid="close-confirm">
        <lawms-icon [name]="data.needsApproval ? 'send' : 'check'" [size]="16" class="gap" />{{ (data.needsApproval ? 'workItems.close.request' : 'workItems.close.confirm') | t }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-form-field { width: 100%; }
    .note { display: flex; gap: 8px; align-items: center; background: #f2f7fd; border-radius: 12px; padding: 10px 12px; margin: 4px 0 12px; font-size: 14px; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class CloseDialogComponent {
  protected readonly data = inject<CloseDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<CloseDialogComponent, CloseWorkItemResponse>);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly outcome = signal('');
  protected readonly exception = signal('');
  protected readonly needsException = signal(false);
  protected readonly approver = signal<PersonOption[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly approvers = () => this.api.closureApprovers(this.data.item.id);

  protected valid(): boolean {
    return this.outcome().trim().length >= 3
      && (!this.needsException() || this.exception().trim().length >= 3)
      && (!this.data.needsApproval || this.approver().length === 1);
  }

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(this.api.close(this.data.item.id, {
        outcome: this.outcome().trim(),
        exceptionReason: this.needsException() ? this.exception().trim() : null,
        approverId: this.data.needsApproval ? this.approver()[0].user.id : null,
        version: this.data.item.version,
      }));
      this.ref.close(r);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'WorkItem.ExceptionRequired') this.needsException.set(true);
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
