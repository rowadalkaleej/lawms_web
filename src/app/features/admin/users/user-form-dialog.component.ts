import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AdminApi } from '../admin.api';
import { CreateUserResponse, JobTitleListItem, RoleListItem, UserDetail, UserRoleChange } from '../admin.models';
import { RoleChangePreviewComponent } from '../job-titles/role-change-preview.component';

/**
 * canAssignRoles: roles.assign_to_user (pick extra roles on create).
 * canChangeTitle: roles.assign_to_user + roles.remove_from_user (a title change re-syncs roles, 06-frontend §5).
 */
export interface UserFormData { user?: UserDetail; roles: RoleListItem[]; canAssignRoles: boolean; canChangeTitle: boolean; isSelf?: boolean; }
export type UserFormResult = { created: CreateUserResponse; name: string } | { updated: true };

@Component({
  selector: 'lawms-user-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, TranslatePipe, RoleChangePreviewComponent],
  templateUrl: './user-form-dialog.component.html',
  styles: `
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; padding-top: 8px; }
    .full { grid-column: 1 / -1; }
    .bad { color: var(--lawms-red-text); }
    .gender { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0 0 18px; font-size: 14px; font-weight: 500; }
    .gender small { display: block; width: 100%; font-weight: 400; }
    .gives { margin: -10px 0 16px; font-size: 13px; color: var(--lawms-muted); display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .gives .lawms-chip { font-size: 12px; }
    .note { margin: -8px 0 16px; font-size: 13px; color: var(--lawms-muted); }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class UserFormDialogComponent {
  private readonly api = inject(AdminApi);
  private readonly ref = inject(MatDialogRef<UserFormDialogComponent, UserFormResult>);
  protected readonly language = inject(LanguageService);
  protected readonly data = inject<UserFormData>(MAT_DIALOG_DATA);
  protected readonly editing = !!this.data.user;

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: this.editing ? [] : [Validators.required, Validators.email] }),
    firstNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    firstNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    jobTitleId: new FormControl<string | null>(null, { validators: this.editing ? [] : [Validators.required] }),
    phoneNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    preferredLanguage: new FormControl('ar', { nonNullable: true }),
    gender: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    roleIds: new FormControl<string[]>([], { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    sendWelcomeEmail: new FormControl(false, { nonNullable: true }),
  });
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly titles = signal<JobTitleListItem[]>([]);
  private readonly titleId = toSignal(this.form.controls.jobTitleId.valueChanges, { initialValue: this.data.user?.jobTitleId ?? null });
  protected readonly selectedTitle = computed(() => this.titles().find((t) => t.id === this.titleId()) ?? null);
  /** Roles the selected title would add / remove for this person (editing only). */
  protected readonly preview = signal<UserRoleChange | null>(null);
  protected readonly previewLoading = signal(false);
  private previewRequest = 0;

  constructor() {
    const u = this.data.user;
    if (u) {
      this.form.patchValue({
        email: u.email, firstNameAr: u.firstNameAr, lastNameAr: u.lastNameAr, firstNameEn: u.firstNameEn, lastNameEn: u.lastNameEn,
        jobTitleId: u.jobTitleId ?? null, phoneNumber: u.phoneNumber ?? '', preferredLanguage: u.preferredLanguage,
        gender: u.gender ?? '',
      });
      this.form.controls.email.disable();
    }
    if (this.editing && (!this.data.canChangeTitle || this.data.isSelf)) this.form.controls.jobTitleId.disable();
    firstValueFrom(this.api.jobTitles()).then((t) => this.titles.set(t)).catch(() => undefined);
    this.form.controls.jobTitleId.valueChanges.subscribe((id) => void this.loadPreview(id));
  }

  protected titleName(t: { nameAr: string; nameEn: string }): string {
    return this.language.pick(t.nameAr, t.nameEn);
  }

  /** The current title is shown even when it was deactivated or the list did not load. */
  protected readonly currentTitleMissing = computed(() => {
    const u = this.data.user;
    return !!u?.jobTitleId && !this.titles().some((t) => t.id === u.jobTitleId);
  });

  private async loadPreview(id: string | null): Promise<void> {
    const u = this.data.user;
    const req = ++this.previewRequest;
    if (!u || !id || id === u.jobTitleId) { this.preview.set(null); return; }
    this.previewLoading.set(true);
    try {
      const p = await firstValueFrom(this.api.jobTitlePreview(u.id, id));
      if (req === this.previewRequest) this.preview.set(p);
    } catch {
      if (req === this.previewRequest) this.preview.set(null);
    } finally {
      if (req === this.previewRequest) this.previewLoading.set(false);
    }
  }

  protected roleName(r: RoleListItem): string {
    return this.language.pick(r.nameAr, r.nameEn);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.busy.set(true);
    this.errors.set({});
    this.formError.set('');
    const v = this.form.getRawValue();
    const fields = {
      firstNameEn: v.firstNameEn.trim(), lastNameEn: v.lastNameEn.trim(), firstNameAr: v.firstNameAr.trim(), lastNameAr: v.lastNameAr.trim(),
      jobTitleId: v.jobTitleId ?? null, phoneNumber: v.phoneNumber.trim() || null,
      preferredLanguage: v.preferredLanguage, gender: v.gender,
    };
    try {
      if (this.data.user) {
        await firstValueFrom(this.api.updateUser(this.data.user.id, fields));
        this.ref.close({ updated: true });
      } else {
        const created = await firstValueFrom(this.api.createUser({
          ...fields, email: v.email.trim(), roleIds: v.roleIds, password: v.password || null, sendWelcomeEmail: v.sendWelcomeEmail,
        }));
        this.ref.close({ created, name: this.language.pick(`${fields.firstNameAr} ${fields.lastNameAr}`, `${fields.firstNameEn} ${fields.lastNameEn}`) });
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
