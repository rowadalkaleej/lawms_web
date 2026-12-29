import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemsApi } from '../data/work-items.api';
import { WorkItemDetail } from '../data/work-item.models';
import { formatBytes } from '../shared/files';
import { KpiHistoryChoiceComponent } from '../../kpis/shared/kpi-history-choice.component';
import { KpiHistoryChoice } from '../../kpis/data/kpi.models';

export interface DeleteDialogData {
  item: WorkItemDetail;
  counts: { people: number; updates: number; comments: number; files: number; bytes: number };
}

/**
 * Delete an archived work item for good (design row 10 A, 11 §7): what will be removed, a reason, the typed
 * reference and the user's password. The button only enables when all are filled.
 */
@Component({
  selector: 'lawms-wi-delete-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent, KpiHistoryChoiceComponent],
  template: `
    <h2 mat-dialog-title>{{ 'workItems.delete.title' | t }}</h2>
    <mat-dialog-content>
      <div class="warn" role="note">
        <strong><lawms-icon name="alert" [size]="16" />{{ 'workItems.delete.cannotUndo' | t }}</strong>
        <span>{{ 'workItems.delete.willRemove' | t }}</span>
        <ul>
          <li>{{ 'workItems.delete.peopleUpdatesComments' | t: { people: data.counts.people, updates: data.counts.updates, comments: data.counts.comments } }}</li>
          <li>{{ 'workItems.delete.files' | t: { count: data.counts.files, size: size() } }}</li>
          @if (data.item.archive?.documents; as n) { <li data-testid="delete-documents">{{ 'documents.goWith' | t: { n } }}</li> }
          <li>{{ 'workItems.delete.history' | t }}</li>
        </ul>
        <small>{{ 'workItems.delete.tombstone' | t }}</small>
      </div>
      <lawms-kpi-history-choice [workItemId]="data.item.id" [(choice)]="kpiHistory" />
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
        <input matInput maxlength="1000" [ngModel]="reason()" (ngModelChange)="reason.set($event)" cdkFocusInitial data-testid="delete-reason" />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.delete.typeReference' | t: { reference: data.item.reference } }}</mat-label>
        <input matInput class="ltr" autocomplete="off" [ngModel]="confirm()" (ngModelChange)="confirm.set($event)" data-testid="delete-reference" />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.delete.password' | t }}</mat-label>
        <input matInput type="password" autocomplete="current-password" [ngModel]="password()" (ngModelChange)="password.set($event)" data-testid="delete-password" />
        <mat-hint>{{ 'workItems.delete.passwordHint' | t }}</mat-hint>
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="danger" type="button" [disabled]="!ready() || busy()" (click)="ok()" data-testid="delete-confirm">
        <lawms-icon name="trash" [size]="16" class="gap" />{{ 'workItems.delete.confirm' | t }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .warn { display: flex; flex-direction: column; gap: 6px; background: #fdecec; color: var(--lawms-red-text); border-radius: 16px; padding: 14px 16px; margin-bottom: 14px; font-size: 14px; }
    .warn strong { display: inline-flex; gap: 6px; align-items: center; }
    .warn ul { margin: 0; padding-inline-start: 20px; line-height: 1.8; }
    mat-form-field { width: 100%; }
    .danger { --mat-button-filled-container-color: var(--lawms-red-text); }
    .gap { margin-inline-end: 6px; }
  `,
})
export class DeleteDialogComponent {
  protected readonly data = inject<DeleteDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<DeleteDialogComponent, boolean>);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly reason = signal('');
  protected readonly confirm = signal('');
  protected readonly password = signal('');
  protected readonly kpiHistory = signal<KpiHistoryChoice>('keep');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly size = computed(() => formatBytes(this.data.counts.bytes, this.language.lang()));
  protected readonly ready = computed(() =>
    this.reason().trim().length >= 3 && this.confirm().trim().toUpperCase() === this.data.item.reference.toUpperCase() && this.password().length > 0);

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.delete(this.data.item.id, { reason: this.reason().trim(), confirmReference: this.confirm().trim(), password: this.password(), kpiHistory: this.kpiHistory() }));
      this.ref.close(true);
    } catch (e) {
      this.password.set('');
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
