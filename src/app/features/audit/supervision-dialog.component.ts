import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { UserReference } from '../admin/admin.models';
import { AuditApi } from './audit.api';
import { AuditSupervision } from './audit.models';
import { UserPickerComponent } from './user-picker.component';

export interface SupervisionDialogData { supervision?: AuditSupervision; }

/** Pick a supervisor, then the employees whose activity they see (Q13). An empty list removes the assignment. */
@Component({
  selector: 'lawms-supervision-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, TranslatePipe, UserPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ (data.supervision ? 'audit.settings.editSupervisor' : 'audit.settings.addSupervisor') | t }}</h2>
    <mat-dialog-content>
      @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
      <h3>{{ 'audit.settings.supervisor' | t }}</h3>
      @if (data.supervision) {
        <p class="who">{{ language.pick(data.supervision.supervisor.fullNameAr, data.supervision.supervisor.fullNameEn) }}</p>
      } @else {
        <lawms-user-picker [(selected)]="supervisor" [max]="1" label="audit.settings.supervisor" testId="supervisor-picker" />
      }
      <h3>{{ 'audit.settings.employees' | t }}</h3>
      <lawms-user-picker [(selected)]="employees" [exclude]="supervisorIds()" label="audit.settings.addEmployee" testId="employee-picker" />
      <p class="muted">{{ 'audit.settings.supervisionHint' | t }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" (click)="save()" [disabled]="busy() || !supervisorId()" data-testid="supervision-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    h3 { font-size: 14px; margin: 14px 0 6px; color: var(--lawms-muted); font-weight: 500; }
    .who { margin: 0; font-weight: 500; }
    .muted { color: var(--lawms-muted); font-size: 13px; margin: 10px 0 0; line-height: 1.6; }
  `,
})
export class SupervisionDialogComponent {
  private readonly api = inject(AuditApi);
  private readonly ref = inject(MatDialogRef<SupervisionDialogComponent, boolean>);
  protected readonly language = inject(LanguageService);
  protected readonly data = inject<SupervisionDialogData>(MAT_DIALOG_DATA);
  protected readonly supervisor = signal<UserReference[]>(this.data.supervision ? [this.data.supervision.supervisor] : []);
  protected readonly employees = signal<UserReference[]>(this.data.supervision ? [...this.data.supervision.employees] : []);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected supervisorId(): string | undefined { return this.supervisor()[0]?.id; }
  protected supervisorIds(): string[] { return this.supervisor().map((u) => u.id); }

  protected async save(): Promise<void> {
    const id = this.supervisorId();
    if (!id) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.setSupervision(id, this.employees().map((u) => u.id)));
      this.ref.close(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
