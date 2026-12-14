import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../../core/auth/auth.api';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { AuthFrameComponent } from '../shared/auth-frame.component';

@Component({
  selector: 'lawms-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, TranslatePipe, IconComponent, AuthFrameComponent],
  template: `
    <lawms-auth-frame>
      <section class="panel">
        <div class="stripe" aria-hidden="true"><span></span><span></span><span></span></div>
        <form class="content" (ngSubmit)="submit()" novalidate>
          <div class="head">
            <span class="head-icon"><lawms-icon name="mail" [size]="26" /></span>
            <div><h1>{{ 'auth.forgot.title' | t }}</h1><p class="sub">{{ 'auth.forgot.subtitle' | t }}</p></div>
          </div>
          @if (sent()) {
            <div class="lawms-alert success" role="status"><lawms-icon name="check" [size]="20" /><span>{{ 'auth.forgot.sent' | t }}</span></div>
          }
          @if (error()) {
            <div class="lawms-alert error" role="alert"><lawms-icon name="alert" [size]="20" /><span>{{ error() }}</span></div>
          }
          <mat-form-field appearance="outline">
            <mat-label>{{ 'auth.login.email' | t }}</mat-label>
            <input matInput type="email" dir="ltr" [formControl]="email" autocomplete="username" required />
            @if (email.hasError('required')) { <mat-error>{{ 'common.required' | t }}</mat-error> }
            @else if (email.hasError('email')) { <mat-error>{{ 'common.invalidEmail' | t }}</mat-error> }
          </mat-form-field>
          <div class="actions">
            <a routerLink="/auth/login"><lawms-icon name="arrow" [size]="18" />{{ 'auth.forgot.back' | t }}</a>
            <button mat-flat-button class="lawms-cta primary" type="submit" [disabled]="busy()">{{ 'auth.forgot.submit' | t }}</button>
          </div>
        </form>
      </section>
    </lawms-auth-frame>
  `,
  styleUrl: '../shared/auth-card.scss',
})
export class ForgotPasswordComponent {
  private readonly api = inject(AuthApi);
  private readonly language = inject(LanguageService);
  protected readonly email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] });
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    if (this.email.invalid) { this.email.markAsTouched(); return; }
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.forgotPassword(this.email.value.trim()));
      this.sent.set(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
