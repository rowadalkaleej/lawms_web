import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { WorkItemsApi } from '../data/work-items.api';
import { PersonOption, VersionResponse, WorkItemDetail } from '../data/work-item.models';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';

/** Transfer ownership: the old owner stays as a member (03-design §8). */
@Component({
  selector: 'lawms-wi-transfer-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'workItems.transfer.title' | t }}</h2>
    <mat-dialog-content>
      <p class="body">{{ 'workItems.transfer.body' | t }}</p>
      <lawms-wi-person-picker [max]="1" label="workItems.transfer.newOwner" [selected]="owner()" (selectedChange)="owner.set($event)" [exclude]="[item.owner.id]" testId="transfer-owner" />
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
        <textarea matInput rows="2" maxlength="1000" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="transfer-reason"></textarea>
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || owner().length !== 1 || reason().trim().length < 3" (click)="ok()" data-testid="transfer-confirm">{{ 'workItems.transfer.confirm' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `.body { margin: 0 0 12px; line-height: 1.7; } mat-form-field { width: 100%; margin-top: 10px; }`,
})
export class TransferDialogComponent {
  protected readonly item = inject<WorkItemDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<TransferDialogComponent, VersionResponse>);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly owner = signal<PersonOption[]>([]);
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      this.ref.close(await firstValueFrom(this.api.transfer(this.item.id, this.owner()[0].user.id, this.reason().trim(), this.item.version)));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
