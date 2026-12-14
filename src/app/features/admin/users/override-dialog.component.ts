import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AdminApi } from '../admin.api';
import { PermissionGroup } from '../admin.models';

export interface OverrideDialogData { userId: string; grant: boolean; catalog: PermissionGroup[]; permission?: string; }

@Component({
  selector: 'lawms-override-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ (data.grant ? 'users.override.grantTitle' : 'users.override.denyTitle') | t }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
        <mat-form-field appearance="outline"><mat-label>{{ 'users.override.permission' | t }}</mat-label>
          <mat-select formControlName="permission">
            @for (g of data.catalog; track g.group) {
              <mat-optgroup [label]="language.pick(g.nameAr, g.nameEn)">
                @for (p of g.permissions; track p.key) { <mat-option [value]="p.key">{{ language.pick(p.nameAr, p.nameEn) }} <span class="key ltr">{{ p.key }}</span></mat-option> }
              </mat-optgroup>
            }
          </mat-select>
          @if (errors()['permission']) { <mat-hint class="bad">{{ errors()['permission'] }}</mat-hint> }
        </mat-form-field>
        <mat-form-field appearance="outline"><mat-label>{{ 'users.override.reason' | t }}</mat-label>
          <textarea matInput formControlName="reason" rows="3" maxlength="500"></textarea>
          @if (errors()['reason']) { <mat-hint class="bad">{{ errors()['reason'] }}</mat-hint> } @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
        </mat-form-field>
        <mat-form-field appearance="outline"><mat-label>{{ 'users.override.expiresAt' | t }} ({{ 'common.optional' | t }})</mat-label>
          <input matInput type="date" formControlName="expiresAt" [min]="today" />
          <mat-hint>{{ 'users.override.noExpiry' | t }}</mat-hint>
          @if (errors()['expiresAt']) { <mat-hint class="bad" align="end">{{ errors()['expiresAt'] }}</mat-hint> }
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
        <button mat-flat-button type="submit" [class.danger]="!data.grant" [disabled]="busy()">{{ (data.grant ? 'users.detail.grant' : 'users.detail.deny') | t }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-form-field { width: 100%; margin-top: 6px; }
    .key { font-size: 12px; color: var(--lawms-muted); margin-inline-start: 6px; }
    .bad { color: var(--lawms-red-text); }
    .danger { --mat-button-filled-container-color: var(--lawms-red-text); }
  `,
})
export class OverrideDialogComponent {
  private readonly api = inject(AdminApi);
  private readonly ref = inject(MatDialogRef<OverrideDialogComponent, boolean>);
  protected readonly language = inject(LanguageService);
  protected readonly data = inject<OverrideDialogData>(MAT_DIALOG_DATA);
  protected readonly today = new Date().toISOString().slice(0, 10);
  protected readonly form = new FormGroup({
    permission: new FormControl(this.data.permission ?? '', { nonNullable: true, validators: [Validators.required] }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] }),
    expiresAt: new FormControl('', { nonNullable: true }),
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly anyCatalog = computed(() => this.data.catalog.length > 0);

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});
    const v = this.form.getRawValue();
    try {
      await firstValueFrom(this.api.addOverride(this.data.userId, {
        permission: v.permission, isGranted: this.data.grant, reason: v.reason.trim(),
        expiresAt: v.expiresAt ? new Date(`${v.expiresAt}T23:59:59`).toISOString() : null,
      }));
      this.ref.close(true);
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
