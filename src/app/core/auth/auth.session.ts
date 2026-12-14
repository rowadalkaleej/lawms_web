import { DOCUMENT } from '@angular/common';
import { Injectable, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../http/api-error';
import { LanguageService } from '../i18n/language.service';
import { AuthApi } from './auth.api';
import { AuthResponse } from './auth.models';
import { AuthStore } from './auth.store';
import { TokenStorage } from './token.storage';

const LOCK_NAME = 'lawms-refresh';
const CHANNEL_NAME = 'lawms-auth';
/** Refresh this long before the access token expires, while the tab is visible. */
const PROACTIVE_MS = 60_000;

type AuthMessage =
  | { type: 'token'; response: AuthResponse }
  | { type: 'logout'; reason: string };

/** Codes from the refresh endpoint that mean the session is over (06-frontend §10). */
const SESSION_OVER = new Set([
  'Auth.InvalidRefreshToken',
  'Auth.RefreshTokenReused',
  'Auth.SessionExpired',
  'Auth.UserInactive',
  'Auth.CsrfRejected',
]);

/**
 * Owns the session lifecycle: sign-in, silent restore on load, refresh and sign-out.
 *
 * Refresh is single-flight inside a tab and serialized across tabs with the Web Locks API,
 * because the API has no grace window and treats a second use of a rotated refresh token as theft.
 * The tab that refreshes shares the new access token with the others over a BroadcastChannel.
 */
@Injectable({ providedIn: 'root' })
export class AuthSession implements OnDestroy {
  private readonly api = inject(AuthApi);
  private readonly tokens = inject(TokenStorage);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  private readonly document = inject(DOCUMENT);
  private readonly channel: BroadcastChannel | null =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
  private inFlight: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly onVisible = () => {
    if (this.document.visibilityState === 'visible' && this.store.isAuthenticated() && this.dueSoon()) {
      void this.refresh();
    }
  };

  constructor() {
    if (this.channel) this.channel.onmessage = (event: MessageEvent<AuthMessage>) => this.onMessage(event.data);
    this.document.addEventListener('visibilitychange', this.onVisible);
  }

  ngOnDestroy(): void {
    this.channel?.close();
    this.document.removeEventListener('visibilitychange', this.onVisible);
    this.clearTimer();
  }

  /** App start: the access token was in memory only, so try one silent refresh. Never navigates. */
  async restore(): Promise<void> {
    await this.refresh({ silent: true }).catch(() => false);
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const response = await firstValueFrom(this.api.login(email, password));
    this.apply(response, true);
    const preferred = response.user.preferredLanguage;
    if (preferred === 'ar' || preferred === 'en') this.language.set(preferred);
    return response;
  }

  /**
   * Gets a new access token. Resolves true on success, false when the session is over.
   * A network error rejects without signing out.
   */
  refresh(options: { silent?: boolean } = {}): Promise<boolean> {
    this.inFlight ??= this.serialized(options.silent ?? false).finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.api.logout()).catch(() => undefined);
    this.end('signedOut');
  }

  async logoutEverywhere(): Promise<void> {
    await firstValueFrom(this.api.logoutEverywhere()).catch(() => undefined);
    this.end('signedOut');
  }

  /** Changes the password; the API answers with a fresh access token for this session. */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    this.apply(await firstValueFrom(this.api.changePassword(currentPassword, newPassword)), true);
  }

  markPasswordChangeRequired(): void {
    this.store.patchUser({ mustChangePassword: true });
    void this.router.navigateByUrl('/auth/change-password');
  }

  /** Clears this tab and every other tab, then goes to the sign-in page with a reason. */
  end(reason: string, broadcast = true): void {
    this.clearLocal();
    if (broadcast) this.post({ type: 'logout', reason });
    void this.router.navigate(['/auth/login'], { queryParams: { reason } });
  }

  private async serialized(silent: boolean): Promise<boolean> {
    const startVersion = this.tokens.version;
    const run = async (): Promise<boolean> => {
      // Another tab refreshed while this one waited for the lock: use its token, do not rotate again.
      if (this.tokens.version !== startVersion && this.tokens.token && this.tokens.expiresAt - Date.now() > PROACTIVE_MS) {
        return true;
      }
      try {
        this.apply(await firstValueFrom(this.api.refresh()), true);
        return true;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403 || SESSION_OVER.has(error.code))) {
          if (silent) {
            this.clearLocal();
          } else {
            this.end(error.code === 'Auth.SessionExpired' || error.code === 'Auth.RefreshTokenReused' ? 'sessionEnded' : 'expired');
          }
          return false;
        }
        throw error;
      }
    };
    const locks = this.document.defaultView?.navigator.locks;
    return locks ? locks.request(LOCK_NAME, run) : run();
  }

  private apply(response: AuthResponse, broadcast: boolean): void {
    this.tokens.set(response.accessToken, response.accessTokenExpiresAt);
    this.store.setUser({ ...response.user, mustChangePassword: response.mustChangePassword }, response.sessionExpiresAt);
    this.schedule();
    if (broadcast) this.post({ type: 'token', response });
  }

  private onMessage(message: AuthMessage): void {
    if (message.type === 'token') {
      this.apply(message.response, false);
    } else if (message.type === 'logout') {
      const wasSignedIn = this.store.isAuthenticated();
      this.clearLocal();
      if (wasSignedIn) void this.router.navigate(['/auth/login'], { queryParams: { reason: message.reason } });
    }
  }

  private clearLocal(): void {
    this.tokens.clear();
    this.store.clear();
    this.clearTimer();
  }

  private schedule(): void {
    this.clearTimer();
    const delay = Math.max(this.tokens.expiresAt - Date.now() - PROACTIVE_MS, 1_000);
    this.timer = setTimeout(() => {
      if (this.document.visibilityState === 'visible') void this.refresh().catch(() => undefined);
    }, delay);
  }

  private dueSoon(): boolean {
    return this.tokens.expiresAt - Date.now() < PROACTIVE_MS;
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private post(message: AuthMessage): void {
    this.channel?.postMessage(message);
  }
}
