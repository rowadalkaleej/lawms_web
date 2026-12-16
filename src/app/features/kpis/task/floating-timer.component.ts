import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { TimerStore, elapsed } from './timer.store';

/** Floating timer card (design row 13 B): shown on every page while my timer runs; stop saves the entry. */
@Component({
  selector: 'lawms-floating-timer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, IconComponent],
  template: `
    @if (store.running(); as r) {
      <aside class="timer no-print" role="status" [attr.aria-label]="language.t('time.running')" data-testid="floating-timer">
        <a class="ref ltr" [routerLink]="['/tasks', r.reference]">{{ r.reference }}</a>
        <strong class="clock ltr" aria-live="off">{{ clock(r.startedAtUtc) }}</strong>
        <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy()" (click)="stop(r.taskId)" data-testid="timer-stop"><lawms-icon name="pause" [size]="15" class="gap" />{{ language.t('time.stopSave') }}</button>
      </aside>
    }
  `,
  styles: `
    .timer { position: fixed; inset-inline-start: 24px; bottom: 24px; z-index: 30; background: #fff; border-radius: 20px; padding: 14px 16px;
      box-shadow: 0 18px 40px rgba(20, 35, 80, .22); display: flex; flex-direction: column; gap: 6px; min-width: 210px; }
    .ref { color: var(--lawms-muted); font-size: 12.5px; text-decoration: none; }
    .clock { font-size: 28px; color: var(--lawms-navy); letter-spacing: 1px; }
    .gap { margin-inline-end: 6px; }
    @media (max-width: 700px) { .timer { bottom: 84px; inset-inline-start: 12px; } }
  `,
})
export class FloatingTimerComponent {
  protected readonly store = inject(TimerStore);
  protected readonly language = inject(LanguageService);
  private readonly snack = inject(MatSnackBar);
  protected readonly now = signal(Date.now());
  protected readonly busy = signal(false);

  constructor() {
    void this.store.refresh();
    const tick = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  protected clock(start: string): string { return elapsed(start, this.now()); }

  protected async stop(taskId: string): Promise<void> {
    this.busy.set(true);
    try {
      await this.store.stop(taskId);
      this.snack.open(this.language.t('time.saved'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
      void this.store.refresh();
    } finally {
      this.busy.set(false);
    }
  }
}
