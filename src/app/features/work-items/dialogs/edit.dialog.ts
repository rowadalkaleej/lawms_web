import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { WorkItemFormComponent, WorkItemFormValue } from '../create/work-item-form.component';
import { WorkItemsApi } from '../data/work-items.api';
import { VersionResponse, WorkItemDetail } from '../data/work-item.models';

/** Edit the details (title, description, category, priority, dates); people and level have their own panel. */
@Component({
  selector: 'lawms-wi-edit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, TranslatePipe, WorkItemFormComponent],
  template: `
    <h2 mat-dialog-title>{{ 'workItems.edit.title' | t }}</h2>
    <mat-dialog-content>
      <lawms-wi-form mode="edit" [item]="item" [errors]="errors()" (value)="value.set($event)" />
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="save()" data-testid="edit-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>
  `,
})
export class EditDialogComponent {
  protected readonly item = inject<WorkItemDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<EditDialogComponent, VersionResponse>);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly value = signal<WorkItemFormValue | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});

  protected valid(): boolean {
    const v = this.value();
    return !!v && v.title.trim().length >= 3 && !!v.categoryId && !!v.startDate && !!v.dueDate && v.dueDate >= v.startDate;
  }

  protected async save(): Promise<void> {
    const v = this.value();
    if (!v) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.ref.close(await firstValueFrom(this.api.update(this.item.id, {
        title: v.title.trim(), description: v.description?.trim() || null, categoryId: v.categoryId, priority: v.priority,
        startDate: v.startDate, dueDate: v.dueDate, version: this.item.version,
      })));
    } catch (e) {
      this.errors.set(fieldErrors(e));
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
