import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';

/** Eye button for a password input: `<lawms-password-toggle matIconSuffix [input]="ref" />` (SF-01 Q3). */
@Component({
  selector: 'lawms-password-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <button type="button" class="eye" data-testid="password-toggle" (click)="toggle()" [attr.aria-pressed]="shown()"
      [attr.aria-label]="(shown() ? 'auth.password.hide' : 'auth.password.show') | t">
      <lawms-icon [name]="shown() ? 'eyeOff' : 'eye'" [size]="20" />
    </button>
  `,
  styles: `
    .eye { all: unset; cursor: pointer; width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: var(--lawms-muted); margin-inline: 4px; }
    .eye:hover { background: var(--lawms-tint); color: var(--lawms-navy); }
    .eye:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 1px; }
  `,
})
export class PasswordToggleComponent {
  readonly input = input.required<HTMLInputElement>();
  protected readonly shown = signal(false);

  protected toggle(): void {
    this.shown.update((v) => !v);
    this.input().type = this.shown() ? 'text' : 'password';
  }
}
