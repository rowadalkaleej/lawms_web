import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../../core/auth/auth.session';
import { AuthStore } from '../../../core/auth/auth.store';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { LogoComponent } from '../../../core/ui/logo.component';
import { PasswordChecklistComponent } from '../shared/password-checklist.component';
import { passwordOk } from '../shared/password-policy';
import { matchState } from '../shared/password-match';
import { PasswordMatchComponent } from '../shared/password-match.component';
import { PasswordToggleComponent } from '../shared/password-toggle.component';

/** Forced after a temporary password (first sign-in or admin reset); also reachable from My account. */
@Component({
  selector: 'lawms-change-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, TranslatePipe, IconComponent, LogoComponent, PasswordChecklistComponent, PasswordMatchComponent, PasswordToggleComponent],
  templateUrl: './change-password.component.html',
  styleUrls: ['../shared/auth-card.scss', './change-password.component.scss'],
})
export class ChangePasswordComponent {
  private readonly session = inject(AuthSession);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly language = inject(LanguageService);

  protected readonly forced = computed(() => this.store.mustChangePassword());
  protected readonly form = new FormGroup(
    {
      current: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: (g) => (g.value.password === g.value.confirm ? null : { mismatch: true }) },
  );
  protected readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  protected readonly current = toSignal(this.form.controls.current.valueChanges, { initialValue: '' });
  protected readonly confirm = toSignal(this.form.controls.confirm.valueChanges, { initialValue: '' });
  /** SF-01 M1: re-evaluated when either field changes. */
  protected readonly match = computed(() => matchState(this.password(), this.confirm()));
  private readonly confirmInput = viewChild<ElementRef<HTMLInputElement>>('confirmInput');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly currentError = signal('');
  protected readonly passwordError = signal('');

  protected async submit(): Promise<void> {
    const { current, password } = this.form.getRawValue();
    if (this.form.invalid || !passwordOk(password, current)) {
      this.form.markAllAsTouched();
      // SF-01 M5: a wrong confirmation keeps the field red and gets the focus.
      if (this.form.hasError('mismatch') && passwordOk(password, current)) this.confirmInput()?.nativeElement.focus();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.currentError.set('');
    this.passwordError.set('');
    try {
      await this.session.changePassword(current, password);
      this.form.reset();
      this.snack.open(this.language.t('auth.change.done'), undefined, { duration: 4000 });
      await this.router.navigateByUrl('/overview');
    } catch (e) {
      const fields = fieldErrors(e);
      if (fields['password'] || fields['newPassword']) this.passwordError.set(fields['password'] ?? fields['newPassword']);
      else if ((e as { code?: string }).code === 'Auth.WrongCurrentPassword') this.currentError.set(errorMessage(this.language, e));
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  protected signOut(): void {
    void this.session.logout();
  }
}
