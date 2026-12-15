import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { MatchState } from './password-match';

/** The line under "Confirm password": keep typing / do not match / match. Icon + text, never colour alone (M4). */
@Component({
  selector: 'lawms-password-match',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  host: { '[attr.data-state]': 'state()', 'data-testid': 'password-match' },
  template: `
    <span class="live" aria-live="polite">
      @if (state() === 'match') { <lawms-icon name="check" [size]="16" [stroke]="2.4" />{{ 'auth.change.match' | t }} }
      @if (state() === 'mismatch') { <lawms-icon name="x" [size]="16" [stroke]="2.4" />{{ 'auth.change.mismatch' | t }} }
    </span>
    @if (state() === 'typing') { <span class="typing"><lawms-icon name="info" [size]="16" />{{ 'auth.change.typing' | t }}</span> }
  `,
  styles: `
    :host { display: block; min-height: 0; font-size: 13px; margin-top: -6px; padding-inline: 4px; }
    :host([data-state='empty']) { display: none; }
    span { display: inline-flex; align-items: center; gap: 6px; }
    .live:empty { display: none; }
    :host([data-state='match']) { color: var(--lawms-green-text); }
    :host([data-state='mismatch']) { color: var(--lawms-red-text); }
    .typing { color: var(--lawms-muted); }
  `,
})
export class PasswordMatchComponent {
  readonly state = input<MatchState>('empty');
}
