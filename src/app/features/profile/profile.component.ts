import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth.api';
import { SessionItem } from '../../core/auth/auth.models';
import { AuthSession } from '../../core/auth/auth.session';
import { AuthStore } from '../../core/auth/auth.store';
import { errorMessage, fieldErrors } from '../../core/i18n/error-message';
import { Lang, LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { formatDateTime } from '../../core/util/format';
import { describeUserAgent } from '../../core/util/user-agent';

@Component({
  selector: 'lawms-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatButtonToggleModule, TranslatePipe, IconComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private readonly api = inject(AuthApi);
  private readonly store = inject(AuthStore);
  private readonly session = inject(AuthSession);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);

  protected readonly user = this.store.user;
  protected readonly initial = this.store.initial;
  protected readonly name = computed(() => {
    const u = this.user();
    return u ? this.language.pick(`${u.firstNameAr} ${u.lastNameAr}`, `${u.firstNameEn} ${u.lastNameEn}`) : '';
  });
  protected readonly roles = computed(() => (this.user()?.roles ?? []).map((r) => this.language.pick(r.nameAr, r.nameEn)).join(' · '));

  protected readonly form = new FormGroup({
    firstNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    firstNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    phoneNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    preferredLanguage: new FormControl<Lang>('ar', { nonNullable: true }),
  });
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly formError = signal('');

  protected readonly sessions = signal<SessionItem[] | null>(null);
  protected readonly sessionsError = signal('');
  protected readonly ending = signal<string | null>(null);

  constructor() {
    const u = this.user();
    if (u) {
      this.form.setValue({
        firstNameAr: u.firstNameAr, lastNameAr: u.lastNameAr, firstNameEn: u.firstNameEn, lastNameEn: u.lastNameEn,
        phoneNumber: u.phoneNumber ?? '', preferredLanguage: u.preferredLanguage === 'en' ? 'en' : 'ar',
      });
    }
    void this.loadSessions();
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    this.serverErrors.set({});
    this.formError.set('');
    const v = this.form.getRawValue();
    try {
      await firstValueFrom(this.api.updateMe({ ...v, phoneNumber: v.phoneNumber.trim() || null }));
      this.store.patchUser({ ...v, phoneNumber: v.phoneNumber.trim() || null });
      this.language.set(v.preferredLanguage);
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
    } catch (e) {
      const fields = fieldErrors(e);
      this.serverErrors.set(fields);
      if (!Object.keys(fields).length) this.formError.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  protected device(s: SessionItem) {
    return describeUserAgent(s.userAgent);
  }

  protected when(value: string): string {
    return formatDateTime(value, this.language.lang());
  }

  protected async end(s: SessionItem): Promise<void> {
    this.ending.set(s.familyId);
    try {
      await firstValueFrom(this.api.revokeSession(s.familyId));
      this.sessions.update((list) => (list ?? []).filter((x) => x.familyId !== s.familyId));
      this.snack.open(this.language.t('profile.endConfirm'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.ending.set(null);
    }
  }

  protected logoutEverywhere(): void {
    void this.session.logoutEverywhere();
  }

  private async loadSessions(): Promise<void> {
    try {
      this.sessions.set(await firstValueFrom(this.api.sessions()));
    } catch (e) {
      this.sessionsError.set(errorMessage(this.language, e));
    }
  }
}
