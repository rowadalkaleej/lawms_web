import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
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
import { JobTitleDetail, RoleListItem } from '../admin.models';

/** title: edit names / descriptions; none: create (with roles when canSetRoles). */
export interface JobTitleFormData { title?: JobTitleDetail; canSetRoles?: boolean; }

const name = [Validators.required, Validators.minLength(2), Validators.maxLength(150)];

/** Create a job title, or edit its names and descriptions (roles are edited on the detail with a preview). */
@Component({
  selector: 'lawms-job-title-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ (editing ? 'jobTitles.form.editTitle' : 'jobTitles.form.createTitle') | t }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        @if (formError()) { <div class="lawms-alert error" role="alert"><span>{{ formError() }}</span></div> }
        <div class="grid">
          <mat-form-field appearance="outline"><mat-label>{{ 'jobTitles.form.nameAr' | t }}</mat-label>
            <input matInput dir="rtl" formControlName="nameAr" data-testid="jt-name-ar" />
            @if (errors()['nameAr']) { <mat-hint class="bad">{{ errors()['nameAr'] }}</mat-hint> } @else { <mat-error>{{ 'jobTitles.form.nameRule' | t }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline"><mat-label>{{ 'jobTitles.form.nameEn' | t }}</mat-label>
            <input matInput dir="ltr" formControlName="nameEn" data-testid="jt-name-en" />
            @if (errors()['nameEn']) { <mat-hint class="bad">{{ errors()['nameEn'] }}</mat-hint> } @else { <mat-error>{{ 'jobTitles.form.nameRule' | t }}</mat-error> }
          </mat-form-field>
          @if (!editing) {
            <mat-form-field appearance="outline" class="full"><mat-label>{{ 'jobTitles.form.code' | t }} ({{ 'common.optional' | t }})</mat-label>
              <input matInput dir="ltr" formControlName="code" autocomplete="off" />
              <mat-hint>{{ 'jobTitles.form.codeHint' | t }}</mat-hint>
              @if (errors()['code']) { <mat-hint class="bad" align="end">{{ errors()['code'] }}</mat-hint> }
              @else if (form.controls.code.hasError('pattern')) { <mat-error>{{ 'jobTitles.form.codeHint' | t }}</mat-error> }
            </mat-form-field>
          }
          <mat-form-field appearance="outline" class="full"><mat-label>{{ 'jobTitles.form.descriptionAr' | t }}</mat-label>
            <textarea matInput dir="rtl" rows="2" formControlName="descriptionAr"></textarea>
          </mat-form-field>
          <mat-form-field appearance="outline" class="full"><mat-label>{{ 'jobTitles.form.descriptionEn' | t }}</mat-label>
            <textarea matInput dir="ltr" rows="2" formControlName="descriptionEn"></textarea>
          </mat-form-field>
          @if (!editing && data.canSetRoles) {
            <mat-form-field appearance="outline" class="full"><mat-label>{{ 'jobTitles.form.roles' | t }}</mat-label>
              <mat-select formControlName="roleIds" multiple data-testid="jt-roles">
                @for (r of roles(); track r.id) { <mat-option [value]="r.id">{{ language.pick(r.nameAr, r.nameEn) }}</mat-option> }
              </mat-select>
              <mat-hint>{{ 'jobTitles.form.rolesHint' | t }}</mat-hint>
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
        <button mat-flat-button class="lawms-cta" type="submit" [disabled]="busy()" data-testid="jt-save">{{ (editing ? 'common.save' : 'common.create') | t }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; padding-top: 8px; }
    .full { grid-column: 1 / -1; }
    .bad { color: var(--lawms-red-text); }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class JobTitleFormDialogComponent {
  private readonly api = inject(AdminApi);
  private readonly ref = inject(MatDialogRef<JobTitleFormDialogComponent, string>);
  protected readonly language = inject(LanguageService);
  protected readonly data = inject<JobTitleFormData>(MAT_DIALOG_DATA);
  protected readonly editing = !!this.data.title;
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');

  protected readonly form = new FormGroup({
    nameAr: new FormControl(this.data.title?.nameAr ?? '', { nonNullable: true, validators: name }),
    nameEn: new FormControl(this.data.title?.nameEn ?? '', { nonNullable: true, validators: name }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^[a-z][a-z0-9_]{1,49}$/)] }),
    descriptionAr: new FormControl(this.data.title?.descriptionAr ?? '', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    descriptionEn: new FormControl(this.data.title?.descriptionEn ?? '', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    roleIds: new FormControl<string[]>([], { nonNullable: true }),
  });

  constructor() {
    if (!this.editing && this.data.canSetRoles) {
      firstValueFrom(this.api.roles()).then((r) => this.roles.set(r.filter((x) => x.isActive))).catch(() => undefined);
    }
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const fields = {
      nameAr: v.nameAr.trim(), nameEn: v.nameEn.trim(),
      descriptionAr: v.descriptionAr.trim() || null, descriptionEn: v.descriptionEn.trim() || null,
    };
    this.busy.set(true);
    this.errors.set({});
    this.formError.set('');
    try {
      if (this.data.title) {
        await firstValueFrom(this.api.updateJobTitle(this.data.title.id, fields));
        this.ref.close(this.data.title.id);
      } else {
        const r = await firstValueFrom(this.api.createJobTitle({ ...fields, code: v.code.trim() || null, roleIds: this.data.canSetRoles ? v.roleIds : [] }));
        this.ref.close(r.id);
      }
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.formError.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
