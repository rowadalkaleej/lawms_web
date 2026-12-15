import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language.service';
import { MatchState } from './password-match';
import { PasswordMatchComponent } from './password-match.component';
import { PasswordToggleComponent } from './password-toggle.component';
import { PasswordChecklistComponent } from './password-checklist.component';

@Component({
  imports: [PasswordMatchComponent, PasswordToggleComponent, PasswordChecklistComponent],
  template: `
    <input #pw type="password" value="secret" />
    <lawms-password-toggle [input]="pw" />
    <lawms-password-match [state]="state()" />
    <lawms-password-checklist [value]="value()" />
  `,
})
class HostComponent {
  readonly state = signal<MatchState>('empty');
  readonly value = signal('');
}

describe('password fields (SF-01)', () => {
  beforeEach(() => TestBed.inject(LanguageService).set('en'));

  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it.each<[MatchState, string]>([
    ['empty', ''],
    ['typing', 'Keep typing, so far it matches'],
    ['mismatch', 'Passwords do not match'],
    ['match', 'Passwords match'],
  ])('shows the %s line', (state, text) => {
    const { fixture, el } = render();
    fixture.componentInstance.state.set(state);
    fixture.detectChanges();
    const line = el.querySelector('lawms-password-match')!;
    expect(line.getAttribute('data-state')).toBe(state);
    expect(line.textContent!.trim()).toBe(text);
    // Only a result is announced, never "keep typing" (M3).
    expect(line.querySelector('[aria-live]')!.textContent!.trim()).toBe(state === 'typing' ? '' : text);
  });

  it('the eye button shows and hides the password', () => {
    const { fixture, el } = render();
    const input = el.querySelector('input')!;
    const button = el.querySelector<HTMLButtonElement>('[data-testid=password-toggle]')!;
    expect(button.getAttribute('aria-label')).toBe('Show password');
    button.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Hide password');
    button.click();
    fixture.detectChanges();
    expect(input.type).toBe('password');
  });

  it('meeting every rule is Good, never Medium (Q2)', () => {
    const { fixture, el } = render();
    fixture.componentInstance.value.set('Rowad#Legal26');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid=strength-level]')!.textContent!.trim()).toBe('Good');
    fixture.componentInstance.value.set('Rowad#Legal2026');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid=strength-level]')!.textContent!.trim()).toBe('Strong');
  });
});
