import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { WorkItemsApi } from '../data/work-items.api';
import { UPDATE_KINDS, UpdateKind } from '../data/work-item.models';

/** "Update progress" from the panel: kind + text (answers any open update request). */
@Component({
  selector: 'lawms-wi-post-update-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'workItems.updates.title' | t }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.updates.kind' | t }}</mat-label>
        <mat-select [ngModel]="kind()" (ngModelChange)="kind.set($event)">
          @for (k of KINDS; track k) { <mat-option [value]="k">{{ 'workItems.updateKind.' + k | t }}</mat-option> }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.updates.new' | t }}</mat-label>
        <textarea matInput rows="4" maxlength="2000" [ngModel]="body()" (ngModelChange)="body.set($event)" [placeholder]="'workItems.updates.placeholder' | t" cdkFocusInitial data-testid="post-update-body"></textarea>
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !body().trim()" (click)="ok()" data-testid="post-update-confirm">{{ 'workItems.updates.post' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `mat-form-field { width: 100%; }`,
})
export class PostUpdateDialogComponent {
  private readonly id = inject<string>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PostUpdateDialogComponent, boolean>);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly KINDS = UPDATE_KINDS;
  protected readonly kind = signal<UpdateKind>('update');
  protected readonly body = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.postUpdate(this.id, this.kind(), this.body().trim()));
      this.ref.close(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
