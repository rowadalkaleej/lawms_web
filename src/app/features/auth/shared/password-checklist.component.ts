import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { checkPassword, strength } from './password-policy';

@Component({
  selector: 'lawms-password-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <div class="head">
      <span>{{ 'auth.policy.title' | t }}</span>
      @if (value()) { <strong class="level" data-testid="strength-level" [attr.data-level]="level()">{{ levelKey() | t }}</strong> }
    </div>
    <div class="meter" [attr.data-level]="level()" role="img" [attr.aria-label]="'auth.policy.strength' | t: { level: (levelKey() | t) }">
      @for (i of bars; track i) { <span [class.on]="i < level()"></span> }
    </div>
    <ul aria-live="polite">
      @for (c of checks(); track c.key) {
        <li [class.ok]="c.ok"><span class="mark">@if (c.ok) { <lawms-icon name="check" [size]="12" [stroke]="3" /> }</span>{{ c.key | t }}</li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; background: var(--lawms-bg); border-radius: 14px; padding: 14px 16px; }
    .head { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: var(--lawms-muted); }
    .level { font-weight: 700; color: var(--lawms-orange-text); }
    .level[data-level='1'] { color: var(--lawms-red-text); }
    .level[data-level='3'], .level[data-level='4'] { color: var(--lawms-green-text); }
    .meter { display: flex; gap: 6px; }
    .meter span { flex: 1; height: 6px; border-radius: 3px; background: var(--lawms-line); }
    .meter[data-level='1'] span.on { background: var(--lawms-red); }
    .meter[data-level='2'] span.on { background: var(--lawms-orange); }
    .meter[data-level='3'] span.on, .meter[data-level='4'] span.on { background: var(--lawms-green); }
    ul { list-style: none; margin: 2px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; }
    li { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--lawms-muted); }
    .mark { width: 20px; height: 20px; border-radius: 50%; box-sizing: border-box; border: 2px solid #b8c4dd; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 20px; }
    li.ok { color: var(--lawms-green-text); }
    li.ok .mark { border: 0; background: var(--lawms-green); color: #fff; }
    @media (max-width: 560px) { ul { grid-template-columns: 1fr; } }
  `,
})
export class PasswordChecklistComponent {
  readonly value = input('');
  readonly current = input('');
  protected readonly bars = [0, 1, 2, 3];
  protected readonly checks = computed(() => checkPassword(this.value(), this.current()));
  protected readonly level = computed(() => strength(this.value()));
  protected readonly levelKey = computed(() => ['auth.policy.weak', 'auth.policy.weak', 'auth.policy.medium', 'auth.policy.good', 'auth.policy.strong'][this.level()]);
}
