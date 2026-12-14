import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../../core/auth/auth.session';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { BrandPatternComponent } from '../../../core/ui/brand-pattern.component';
import { IconComponent } from '../../../core/ui/icon.component';
import { LogoComponent } from '../../../core/ui/logo.component';
import { AuthFrameComponent } from '../shared/auth-frame.component';

/** Only same-app paths are accepted as a return URL (no open redirect). */
export function safeReturnUrl(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.startsWith('/auth/') ? value : '/overview';
}

@Component({
  selector: 'lawms-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatProgressSpinnerModule, TranslatePipe, IconComponent, LogoComponent, BrandPatternComponent, AuthFrameComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly now = signal(Date.now());
  protected readonly notice = this.reasonNotice(this.query.get('reason'));
  protected readonly lockedUntil = computed(() => (this.error()?.code === 'Auth.LockedOut' ? this.error()!.lockoutEnd : null));
  protected readonly countdown = computed(() => {
    const until = this.lockedUntil();
    if (!until) return null;
    const left = Math.max(0, Math.round((until.getTime() - this.now()) / 1000));
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  });
  protected readonly message = computed(() => {
    const e = this.error();
    if (!e) return '';
    return this.lockedUntil() ? this.language.t('errors.Auth.LockedOutFor', { minutes: this.countdown() ?? '' }) : errorMessage(this.language, e);
  });
  protected readonly features = [
    { icon: 'inbox', title: 'auth.login.f1t', body: 'auth.login.f1d' },
    { icon: 'tasks', title: 'auth.login.f2t', body: 'auth.login.f2d' },
    { icon: 'shield', title: 'auth.login.f3t', body: 'auth.login.f3d' },
  ] as const;

  constructor() {
    const id = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
    const email = this.query.get('email');
    if (email) this.form.controls.email.setValue(email);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    try {
      const response = await this.session.login(email.trim(), password);
      this.form.controls.password.reset();
      await this.router.navigateByUrl(response.mustChangePassword ? '/auth/change-password' : safeReturnUrl(this.query.get('returnUrl')));
    } catch (e) {
      this.error.set(e instanceof ApiError ? e : ApiError.from({ status: 0 } as never));
      this.form.controls.password.reset();
    } finally {
      this.busy.set(false);
    }
  }

  private reasonNotice(reason: string | null): { kind: 'info' | 'warn'; key: string } | null {
    switch (reason) {
      case 'signedOut': return { kind: 'info', key: 'auth.login.signedOut' };
      case 'passwordReset': return { kind: 'info', key: 'auth.reset.done' };
      case 'expired':
      case 'sessionEnded': return { kind: 'warn', key: 'auth.login.sessionEnded' };
      default: return null;
    }
  }
}
