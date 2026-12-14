import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { RoleListItem, UserReference } from '../admin/admin.models';
import { AuditApi } from './audit.api';
import { AuditEventSetting } from './audit.models';
import { UserPickerComponent } from './user-picker.component';

export interface RecipientsDialogData { event: AuditEventSetting; roles: RoleListItem[]; }

/** Alert recipients of one event: roles, people and "the actor's supervisors" (06-frontend §3.6). At most 20. */
@Component({
  selector: 'lawms-recipients-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatSelectModule, TranslatePipe, UserPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'audit.settings.recipientsTitle' | t: { event: language.pick(data.event.labelAr, data.event.labelEn) } }}</h2>
    <mat-dialog-content>
      @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
      @if (data.event.isCritical) { <div class="lawms-alert info"><span>{{ 'audit.settings.criticalDefault' | t }}</span></div> }
      <mat-form-field appearance="outline" class="full"><mat-label>{{ 'audit.settings.roles' | t }}</mat-label>
        <mat-select multiple [(ngModel)]="roleIds" data-testid="recipient-roles">
          @for (r of data.roles; track r.id) { <mat-option [value]="r.id">{{ language.pick(r.nameAr, r.nameEn) }}</mat-option> }
        </mat-select>
      </mat-form-field>
      <lawms-user-picker [(selected)]="users" label="audit.settings.people" testId="recipient-people" />
      <mat-checkbox [(ngModel)]="actorSupervisors" class="sup" data-testid="recipient-supervisors">{{ 'audit.settings.actorSupervisors' | t }}</mat-checkbox>
      <p class="muted">{{ 'audit.settings.recipientsMax' | t }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" (click)="save()" [disabled]="busy()" data-testid="recipients-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .full { width: 100%; margin-top: 8px; }
    .sup { display: block; margin-top: 14px; }
    .muted { color: var(--lawms-muted); font-size: 13px; margin: 8px 0 0; }
    .lawms-alert { margin-bottom: 8px; }
  `,
})
export class RecipientsDialogComponent {
  private readonly api = inject(AuditApi);
  private readonly ref = inject(MatDialogRef<RecipientsDialogComponent, boolean>);
  protected readonly language = inject(LanguageService);
  protected readonly data = inject<RecipientsDialogData>(MAT_DIALOG_DATA);
  /** Default recipients are shown as the starting point, but saving stores them explicitly. */
  protected roleIds = this.data.event.recipients.roles.map((r) => r.id);
  protected users: UserReference[] = [...this.data.event.recipients.users];
  protected actorSupervisors = this.data.event.recipients.actorSupervisors;
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.setRecipients(this.data.event.action, { roleIds: this.roleIds, userIds: this.users.map((u) => u.id), actorSupervisors: this.actorSupervisors }));
      this.ref.close(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
