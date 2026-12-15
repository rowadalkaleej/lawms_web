import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { Channel, ChannelState, PreferenceCategory, PreferenceChange, PreferenceType, PreferencesView } from '../../../core/notifications/notifications.models';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { ConfirmData, ConfirmDialogComponent } from '../../admin/shared/confirm-dialog.component';

type ColumnState = 'on' | 'off' | 'mixed' | 'none';

/**
 * Notification preferences as a table (design A, owner's pick): one row per type, a column for in-app and one for
 * email, grouped by category. Used for the signed-in user (no userId) and, with notifications.manage_user_preferences,
 * for another person (userId set). Saves on every switch; reverts with a message if the API refuses.
 */
@Component({
  selector: 'lawms-notification-preferences',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule, MatSlideToggleModule, MatTooltipModule, TranslatePipe, IconComponent],
  templateUrl: './notification-preferences.component.html',
  styleUrl: './notification-preferences.component.scss',
})
export class NotificationPreferencesComponent {
  private readonly api = inject(NotificationsApi);
  private readonly store = inject(NotificationsStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);

  /** Another person's preferences; empty for my own. */
  readonly userId = input<string | null>(null);
  /** Shows the page title and the intro (the standalone page); tabs embed it without. */
  readonly standalone = input(false);

  protected readonly view = signal<PreferencesView | null>(null);
  protected readonly error = signal('');
  protected readonly saving = signal(false);

  constructor() {
    effect(() => {
      const id = this.userId();
      untracked(() => void this.load(id));
    });
    // Changed in another tab or by an administrator: show the new state.
    this.store.preferencesChanged$.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.userId() && !this.saving()) void this.load(null);
    });
  }

  protected readonly categories = computed(() => this.view()?.categories ?? []);

  protected label(x: { labelAr: string; labelEn: string }): string { return this.language.pick(x.labelAr, x.labelEn); }
  protected description(t: PreferenceType): string { return this.language.pick(t.descriptionAr, t.descriptionEn); }

  protected state(t: PreferenceType, channel: Channel): ChannelState | null {
    return channel === 'in_app' ? t.inApp : t.email;
  }

  /** Why a switch cannot change, for the tooltip and the small note. */
  protected reason(s: ChannelState, channel: Channel): string {
    if (channel === 'email' && !this.view()?.hasEmail) return this.language.t('notifications.preferences.noEmail');
    switch (s.reason) {
      case 'mandatory': return this.language.t('notifications.preferences.alwaysOn');
      case 'locked': return this.language.t('notifications.preferences.locked');
      case 'email_paused': return this.language.t('notifications.preferences.emailPausedNote');
      default: return '';
    }
  }

  protected canChange(s: ChannelState, channel: Channel): boolean {
    return s.editable && !(channel === 'email' && !this.view()?.hasEmail);
  }

  protected column(c: PreferenceCategory, channel: Channel): ColumnState {
    const states = c.types.map((t) => this.state(t, channel)).filter((s): s is ChannelState => !!s && this.canChange(s, channel));
    if (!states.length) return 'none';
    const on = states.filter((s) => s.enabled).length;
    return on === 0 ? 'off' : on === states.length ? 'on' : 'mixed';
  }

  protected async set(t: PreferenceType, channel: Channel, enabled: boolean): Promise<void> {
    await this.save([{ type: t.type, channel, enabled }]);
  }

  /** The category's "all" box: one request for every type that can change. */
  protected async setAll(c: PreferenceCategory, channel: Channel, enabled: boolean): Promise<void> {
    const changes = c.types
      .filter((t) => { const s = this.state(t, channel); return !!s && this.canChange(s, channel) && s.enabled !== enabled; })
      .map((t) => ({ type: t.type, channel, enabled }));
    if (changes.length) await this.save(changes);
  }

  protected async setPause(paused: boolean): Promise<void> {
    const before = this.view();
    if (before) this.view.set({ ...before, emailPaused: paused });
    try {
      this.view.set(await firstValueFrom(this.api.setEmailPause(this.userId(), paused)));
    } catch (e) {
      this.view.set(before);
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected async reset(): Promise<void> {
    const data: ConfirmData = {
      title: this.language.t('notifications.preferences.resetTitle'),
      body: this.language.t('notifications.preferences.resetBody'),
      confirm: this.language.t('notifications.preferences.reset'),
    };
    if (!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()))) return;
    try {
      this.view.set(await firstValueFrom(this.api.resetPreferences(this.userId())));
      this.snack.open(this.language.t('notifications.preferences.resetDone'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  private async save(changes: PreferenceChange[]): Promise<void> {
    const before = this.view();
    if (!before) return;
    // Optimistic: flip the switches now, go back if the API refuses (e.g. 409 locked meanwhile).
    this.view.set(apply(before, changes));
    this.saving.set(true);
    try {
      this.view.set(await firstValueFrom(this.api.setPreferences(this.userId(), changes)));
    } catch (e) {
      this.view.set(before);
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.saving.set(false);
    }
  }

  private async load(userId: string | null): Promise<void> {
    try {
      this.view.set(await firstValueFrom(this.api.preferences(userId)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}

function apply(v: PreferencesView, changes: PreferenceChange[]): PreferencesView {
  const key = (type: string, ch: Channel) => `${type}|${ch}`;
  const map = new Map(changes.map((c) => [key(c.type, c.channel), c.enabled]));
  const patch = (t: PreferenceType, ch: Channel, s: ChannelState | null): ChannelState | null => {
    const on = map.get(key(t.type, ch));
    return s && on !== undefined ? { ...s, enabled: on, reason: 'mine' } : s;
  };
  return {
    ...v,
    categories: v.categories.map((c) => ({
      ...c,
      types: c.types.map((t) => ({ ...t, inApp: patch(t, 'in_app', t.inApp), email: patch(t, 'email', t.email) })),
    })),
  };
}
