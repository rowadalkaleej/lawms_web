import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/i18n/error-message';
import { LanguageService } from '../core/i18n/language.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { NotificationItem } from '../core/notifications/notifications.models';
import { NotificationsStore } from '../core/notifications/notifications.store';
import { IconComponent } from '../core/ui/icon.component';
import { ActionListComponent } from '../features/notifications/shared/action-list.component';
import { NotificationRowComponent } from '../features/notifications/shared/notification-row.component';
import { Viewport } from './viewport';

/**
 * The bell (design A, owner's pick): on desktop a Material menu under the bell with the red "waiting for your
 * action" block, then the latest notifications; a click opens what it is about. On phones and foldables the bell
 * opens the notifications page instead (designs C and B).
 */
@Component({
  selector: 'lawms-notification-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatMenuModule, MatButtonModule, RouterLink, TranslatePipe, IconComponent, NotificationRowComponent, ActionListComponent],
  template: `
    @if (menuMode()) {
      <button type="button" class="bell" [class.pulse]="pulsing()" [matMenuTriggerFor]="menu" [attr.aria-label]="label()" data-testid="bell">
        <lawms-icon name="bell" [size]="20" />
        @if (badge()) { <span class="badge" [class.red]="store.actionCount() > 0" data-testid="bell-badge">{{ badge() }}</span> }
      </button>
    } @else {
      <a class="bell" [class.pulse]="pulsing()" routerLink="/notifications" [attr.aria-label]="label()" data-testid="bell">
        <lawms-icon name="bell" [size]="20" />
        @if (badge()) { <span class="badge" [class.red]="store.actionCount() > 0" data-testid="bell-badge">{{ badge() }}</span> }
      </a>
    }
    <span class="visually-hidden" aria-live="polite">{{ store.announcement() }}</span>

    <mat-menu #menu="matMenu" class="lawms-bell-menu" xPosition="before">
      <div class="panel" data-testid="bell-menu">
        <div class="head">
          <strong>{{ 'notifications.title' | t }}</strong>
          <button type="button" class="link" (click)="$event.stopPropagation(); markAll()" [disabled]="store.unread() === 0" data-testid="mark-all-read">
            <lawms-icon name="checks" [size]="16" />{{ 'notifications.markAllRead' | t }}
          </button>
        </div>
        @if (store.actions().length) {
          <lawms-action-list variant="block" [actions]="store.actions().slice(0, 3)" (seeAll)="goTo('/notifications', 'actions')" />
        }
        @for (n of store.latest(); track n.id) {
          <lawms-notification-row [item]="n" (opened)="open(n)" />
        } @empty {
          <p class="empty" data-testid="bell-empty"><lawms-icon name="bell" [size]="28" />{{ 'notifications.emptyAll' | t }}</p>
        }
        <div class="foot">
          <a mat-button routerLink="/notifications" data-testid="see-all">{{ 'notifications.seeAllNotifications' | t }}</a>
          <a mat-icon-button routerLink="/notifications/preferences" [attr.aria-label]="'notifications.preferences.title' | t" data-testid="bell-settings"><lawms-icon name="settings" [size]="18" /></a>
        </div>
      </div>
    </mat-menu>
  `,
  styles: `
    :host { display: inline-flex; }
    .bell { all: unset; box-sizing: border-box; position: relative; width: 42px; height: 42px; border-radius: 50%; background: #fff; color: var(--lawms-navy);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: var(--lawms-shadow); }
    .bell:focus-visible { outline: 3px solid var(--lawms-sky); outline-offset: 2px; }
    .badge { position: absolute; top: -4px; inset-inline-end: -6px; min-width: 20px; height: 20px; padding: 0 5px; box-sizing: border-box; border-radius: 999px;
      background: var(--lawms-orange); color: #1a2d63; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; border: 2px solid var(--lawms-bg); }
    .badge.red { background: #b3261e; color: #fff; }
    .pulse { animation: pulse 1s ease-out 1; }
    @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(246, 140, 31, .6); } 100% { box-shadow: 0 0 0 14px rgba(246, 140, 31, 0); } }
    @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
    .panel { display: flex; flex-direction: column; }
    .head { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--lawms-line); }
    .head strong { font-size: 16px; margin-inline-end: auto; color: var(--lawms-ink); }
    .link { all: unset; cursor: pointer; color: var(--lawms-navy); font-size: 13px; display: inline-flex; gap: 4px; align-items: center; padding: 4px 6px; border-radius: 8px; }
    .link:disabled { color: var(--lawms-muted); cursor: default; }
    .link:focus-visible { outline: 3px solid var(--lawms-sky); }
    .empty { display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--lawms-muted); padding: 28px 16px; margin: 0; font-size: 14px; }
    .foot { display: flex; align-items: center; justify-content: space-between; padding: 4px 8px; }
  `,
})
export class NotificationBellComponent {
  protected readonly store = inject(NotificationsStore);
  private readonly viewport = inject(Viewport);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly trigger = viewChild(MatMenuTrigger);

  /** Desktop only; phones and the foldable / tablet rail go to the page (designs C and B). */
  protected readonly menuMode = computed(() => !this.viewport.phone() && !this.viewport.rail());
  /** Waiting actions first (red), else unread; capped at 99+. */
  protected readonly badge = computed(() => {
    const n = this.store.actionCount() || this.store.unread();
    return n === 0 ? '' : n > 99 ? '99+' : String(n);
  });
  protected readonly label = computed(() =>
    this.language.t('notifications.bellLabel', { unread: this.store.unread(), actions: this.store.actionCount() }),
  );
  protected readonly pulsing = signal(false);

  constructor() {
    let first = true;
    effect((onCleanup) => {
      this.store.pulse();
      if (first) { first = false; return; }
      if (this.trigger()?.menuOpen) return;
      this.pulsing.set(true);
      const t = setTimeout(() => this.pulsing.set(false), 1100);
      onCleanup(() => clearTimeout(t));
    });
  }

  protected open(n: NotificationItem): void {
    void this.store.open(n);
  }

  protected async markAll(): Promise<void> {
    try {
      await this.store.markAllRead();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected goTo(url: string, tab?: string): void {
    this.trigger()?.closeMenu();
    void this.router.navigate([url], tab ? { queryParams: { tab } } : {});
  }
}
