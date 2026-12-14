import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { checkPassword, strength } from './password-policy';

@Component({
  selector: 'lawms-password-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <div class="meter" [attr.data-level]="level()" role="img" [attr.aria-label]="'auth.policy.strength' | t: { level: (levelKey() | t) }">
      @for (i of bars; track i) { <span [class.on]="i < level()"></span> }
    </div>
    @if (value()) { <span class="level" [attr.data-level]="level()">{{ levelKey() | t }}</span> }
    <ul aria-live="polite">
      @for (c of checks(); track c.key) {
        <li [class.ok]="c.ok"><lawms-icon [name]="c.ok ? 'check' : 'x'" [size]="18" [stroke]="2.2" />{{ c.key | t }}</li>
      }
    </ul>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .meter { display: flex; gap: 6px; }
    .meter span { flex: 1; height: 6px; border-radius: 3px; background: var(--lawms-line); }
    .meter[data-level='1'] span.on { background: var(--lawms-red); }
    .meter[data-level='2'] span.on, .meter[data-level='3'] span.on { background: var(--lawms-orange); }
    .meter[data-level='4'] span.on { background: var(--lawms-green); }
    .level { font-size: 13px; color: var(--lawms-orange-text); }
    .level[data-level='4'] { color: var(--lawms-green-text); }
    .level[data-level='1'] { color: var(--lawms-red-text); }
    ul { list-style: none; margin: 0; padding: 14px 16px; background: var(--lawms-bg); border-radius: 14px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    li { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--lawms-red-text); }
    li.ok { color: var(--lawms-green-text); }
    @media (max-width: 560px) { ul { grid-template-columns: 1fr; } }
  `,
})
export class PasswordChecklistComponent {
  readonly value = input('');
  readonly current = input('');
  protected readonly bars = [0, 1, 2, 3];
  protected readonly checks = computed(() => checkPassword(this.value(), this.current()));
  protected readonly level = computed(() => strength(this.value()));
  protected readonly levelKey = computed(() => ['auth.policy.weak', 'auth.policy.weak', 'auth.policy.medium', 'auth.policy.medium', 'auth.policy.strong'][this.level()]);
}
