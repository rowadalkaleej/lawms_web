import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../../core/auth/auth.api';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { AuthFrameComponent } from '../shared/auth-frame.component';
import { PasswordChecklistComponent } from '../shared/password-checklist.component';
import { passwordOk } from '../shared/password-policy';
import { matchState } from '../shared/password-match';
import { PasswordMatchComponent } from '../shared/password-match.component';
import { PasswordToggleComponent } from '../shared/password-toggle.component';

/** From the emailed link `/auth/reset-password?email=&token=` (also the welcome email's "choose your password"). */
@Component({
  selector: 'lawms-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, TranslatePipe, IconComponent, AuthFrameComponent, PasswordChecklistComponent, PasswordMatchComponent, PasswordToggleComponent],
  template: `
    <lawms-auth-frame>
      <section class="panel">
        <div class="stripe" aria-hidden="true"><span></span><span></span><span></span></div>
        <form class="content" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="head">
            <span class="head-icon"><lawms-icon name="key" [size]="26" /></span>
            <div><h1>{{ 'auth.reset.title' | t }}</h1>
              @if (valid) { <p class="sub">{{ 'auth.reset.subtitle' | t: { email: email } }}</p> }</div>
          </div>
          @if (!valid) {
            <div class="lawms-alert error" role="alert"><lawms-icon name="alert" [size]="20" /><span>{{ 'auth.reset.invalidLink' | t }}</span></div>
            <div class="actions"><a routerLink="/auth/forgot-password">{{ 'auth.forgot.title' | t }}</a></div>
          } @else {
            @if (error()) {
              <div class="lawms-alert error" role="alert"><lawms-icon name="alert" [size]="20" /><span>{{ error() }}</span></div>
            }
            <div class="new-block">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'auth.change.new' | t }}</mat-label>
                <input matInput #newInput type="password" formControlName="password" autocomplete="new-password" required />
                <lawms-password-toggle matIconSuffix [input]="newInput" />
                @if (serverField()) { <mat-hint class="server">{{ serverField() }}</mat-hint> }
              </mat-form-field>
              <lawms-password-checklist [value]="password()" />
            </div>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="confirm" [attr.data-match]="match()">
              <mat-label>{{ 'auth.change.confirm' | t }}</mat-label>
              <input matInput #confirmInput type="password" formControlName="confirm" autocomplete="new-password" required
                [attr.aria-invalid]="match() === 'mismatch'" />
              <span matIconSuffix class="suffix">
                @if (match() === 'match') { <span class="badge ok" data-testid="match-badge"><lawms-icon name="check" [size]="14" [stroke]="2.8" /></span> }
                @if (match() === 'mismatch') { <span class="badge bad-badge" data-testid="match-badge"><lawms-icon name="x" [size]="13" [stroke]="2.8" /></span> }
                <lawms-password-toggle [input]="confirmInput" />
              </span>
            </mat-form-field>
            <lawms-password-match [state]="match()" />
            <div class="actions">
              <a routerLink="/auth/login"><lawms-icon name="arrow" [size]="18" />{{ 'auth.forgot.back' | t }}</a>
              <button mat-flat-button class="lawms-cta primary" type="submit" [disabled]="busy()">{{ 'auth.reset.submit' | t }}</button>
            </div>
          }
        </form>
      </section>
    </lawms-auth-frame>
  `,
  styleUrl: '../shared/auth-card.scss',
  styles: `.server { color: var(--lawms-red-text); }`,
})
export class ResetPasswordComponent {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly email = this.params.get('email') ?? '';
  private readonly token = this.params.get('token') ?? '';
  protected readonly valid = !!this.email && !!this.token;
  protected readonly form = new FormGroup(
    {
      password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: (g) => (g.value.password === g.value.confirm ? null : { mismatch: true }) },
  );
  protected readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  protected readonly confirm = toSignal(this.form.controls.confirm.valueChanges, { initialValue: '' });
  protected readonly match = computed(() => matchState(this.password(), this.confirm()));
  private readonly confirmInput = viewChild<ElementRef<HTMLInputElement>>('confirmInput');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly serverField = signal('');

  protected async submit(): Promise<void> {
    const { password } = this.form.getRawValue();
    if (this.form.invalid || !passwordOk(password)) {
      this.form.markAllAsTouched();
      if (this.form.hasError('mismatch') && passwordOk(password)) this.confirmInput()?.nativeElement.focus();
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.serverField.set('');
    try {
      await firstValueFrom(this.api.resetPassword(this.email, this.token, password));
      await this.router.navigate(['/auth/login'], { queryParams: { email: this.email, reason: 'passwordReset' } });
    } catch (e) {
      const fields = fieldErrors(e);
      this.serverField.set(fields['newPassword'] ?? fields['password'] ?? '');
      this.error.set(this.serverField() ? '' : errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
