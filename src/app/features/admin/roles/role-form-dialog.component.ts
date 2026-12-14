import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AdminApi } from '../admin.api';
import { RoleListItem } from '../admin.models';

export interface RoleFormData { role?: RoleListItem; }

/** Create or edit a role's names and description. Permissions are set in the matrix. */
@Component({
  selector: 'lawms-role-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSlideToggleModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ (editing ? 'roles.form.editTitle' : 'roles.form.createTitle') | t }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        @if (formError()) { <div class="lawms-alert error" role="alert"><span>{{ formError() }}</span></div> }
        @if (data.role?.isSystem) { <div class="lawms-alert info"><span>{{ 'roles.form.systemNote' | t }}</span></div> }
        <div class="grid">
          @if (!editing) {
            <mat-form-field appearance="outline" class="full"><mat-label>{{ 'roles.form.name' | t }}</mat-label>
              <input matInput dir="ltr" formControlName="name" autocomplete="off" data-testid="role-key" />
              <mat-hint>{{ 'roles.form.nameHint' | t }}</mat-hint>
              @if (errors()['name']) { <mat-error>{{ errors()['name'] }}</mat-error> }
              @else if (form.controls.name.hasError('pattern')) { <mat-error>{{ 'roles.form.nameHint' | t }}</mat-error> }
              @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
            </mat-form-field>
          }
          <mat-form-field appearance="outline"><mat-label>{{ 'roles.form.nameAr' | t }}</mat-label>
            <input matInput dir="rtl" formControlName="nameAr" />
            @if (errors()['nameAr']) { <mat-hint class="bad">{{ errors()['nameAr'] }}</mat-hint> } @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline"><mat-label>{{ 'roles.form.nameEn' | t }}</mat-label>
            <input matInput dir="ltr" formControlName="nameEn" />
            @if (errors()['nameEn']) { <mat-hint class="bad">{{ errors()['nameEn'] }}</mat-hint> } @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline" class="full"><mat-label>{{ 'roles.form.descriptionAr' | t }}</mat-label>
            <textarea matInput dir="rtl" rows="2" formControlName="descriptionAr"></textarea>
          </mat-form-field>
          <mat-form-field appearance="outline" class="full"><mat-label>{{ 'roles.form.descriptionEn' | t }}</mat-label>
            <textarea matInput dir="ltr" rows="2" formControlName="descriptionEn"></textarea>
          </mat-form-field>
          @if (editing && !data.role?.isSystem) {
            <mat-slide-toggle formControlName="isActive" class="full">{{ 'roles.form.active' | t }}</mat-slide-toggle>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
        <button mat-flat-button class="lawms-cta" type="submit" [disabled]="busy()">{{ (editing ? 'common.save' : 'common.create') | t }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 12px; padding-top: 8px; }
    .full { grid-column: 1 / -1; }
    .bad { color: var(--lawms-red-text); }
    .lawms-alert { margin-bottom: 8px; }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class RoleFormDialogComponent {
  private readonly api = inject(AdminApi);
  private readonly ref = inject(MatDialogRef<RoleFormDialogComponent, boolean>);
  private readonly language = inject(LanguageService);
  protected readonly data = inject<RoleFormData>(MAT_DIALOG_DATA);
  protected readonly editing = !!this.data.role;

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: this.editing ? [] : [Validators.required, Validators.pattern(/^[a-z][a-z0-9_]{2,63}$/)] }),
    nameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    nameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    descriptionAr: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    descriptionEn: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    isActive: new FormControl(true, { nonNullable: true }),
  });
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');

  constructor() {
    const r = this.data.role;
    if (r) {
      this.form.patchValue({ name: r.name, nameAr: r.nameAr, nameEn: r.nameEn, descriptionAr: r.descriptionAr ?? '', descriptionEn: r.descriptionEn ?? '', isActive: r.isActive });
    }
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.busy.set(true);
    this.errors.set({});
    this.formError.set('');
    const v = this.form.getRawValue();
    const common = { nameAr: v.nameAr.trim(), nameEn: v.nameEn.trim(), descriptionAr: v.descriptionAr.trim() || null, descriptionEn: v.descriptionEn.trim() || null };
    try {
      if (this.data.role) {
        await firstValueFrom(this.api.updateRole(this.data.role.id, { ...common, isActive: this.data.role.isSystem ? true : v.isActive }));
      } else {
        await firstValueFrom(this.api.createRole({ ...common, name: v.name.trim(), permissions: [] }));
      }
      this.ref.close(true);
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.formError.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
