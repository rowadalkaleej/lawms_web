import { Injectable, inject, signal } from '@angular/core';
import type { HubConnection } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { AuthSession } from '../auth/auth.session';
import { TokenStorage } from '../auth/token.storage';
import { ActionsMessage, CreatedMessage, ReadMessage } from './notifications.models';

export const HUB_URL = '/hubs/notifications';
/** Get a fresh access token when the current one has less than this left (the hub checks it on connect only). */
const MIN_TOKEN_MS = 30_000;

/**
 * The live channel (03-design §9): server → client only, one connection per tab, joined to the user's group.
 * The access token goes in the query string on this path only (the API masks it in its logs).
 */
@Injectable({ providedIn: 'root' })
export class NotificationsRealtime {
  private readonly tokens = inject(TokenStorage);
  private readonly session = inject(AuthSession);
  private connection: HubConnection | null = null;
  /** The store loads once when it starts; only a later (re)connect may have missed messages. */
  private hasConnected = false;

  readonly connected = signal(false);
  readonly created$ = new Subject<CreatedMessage>();
  readonly read$ = new Subject<ReadMessage>();
  readonly actions$ = new Subject<ActionsMessage>();
  readonly preferences$ = new Subject<void>();
  /** Fires after a reconnect: messages may have been missed, so the store reloads. */
  readonly reconnected$ = new Subject<void>();

  async start(): Promise<void> {
    if (this.connection) return;
    // Loaded on first use: keeps the SignalR client out of the initial bundle (sign-in page).
    const { HubConnectionBuilder, LogLevel } = await import('@microsoft/signalr');
    if (this.connection) return;
    const connection = new HubConnectionBuilder()
      .withUrl(HUB_URL, { accessTokenFactory: () => this.token() })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (ctx) => Math.min(30_000, 1_000 * 2 ** Math.min(ctx.previousRetryCount, 5)) })
      .configureLogging(LogLevel.None)
      .build();
    connection.on('notificationCreated', (m: CreatedMessage) => this.created$.next(m));
    connection.on('notificationsRead', (m: ReadMessage) => this.read$.next(m));
    connection.on('actionsChanged', (m: ActionsMessage) => this.actions$.next(m));
    connection.on('preferencesChanged', () => this.preferences$.next());
    connection.onreconnecting(() => this.connected.set(false));
    connection.onreconnected(() => {
      this.connected.set(true);
      this.reconnected$.next();
    });
    // The server closes the socket when the token is no longer valid (deactivation, sign-out everywhere):
    // try again later with a fresh token; the store polls meanwhile.
    connection.onclose(() => {
      this.connected.set(false);
      if (this.connection === connection) setTimeout(() => void this.connect(connection), 15_000);
    });
    this.connection = connection;
    this.hasConnected = false;
    await this.connect(connection);
  }

  async stop(): Promise<void> {
    const c = this.connection;
    this.connection = null;
    this.connected.set(false);
    if (c) await c.stop().catch(() => undefined);
  }

  private async connect(connection: HubConnection): Promise<void> {
    if (this.connection !== connection || connection.state !== 'Disconnected' || !this.tokens.token) return;
    try {
      await connection.start();
      this.connected.set(true);
      if (this.hasConnected) this.reconnected$.next();
      this.hasConnected = true;
    } catch {
      this.connected.set(false);
      if (this.connection === connection) setTimeout(() => void this.connect(connection), 15_000);
    }
  }

  private async token(): Promise<string> {
    if (!this.tokens.token || this.tokens.expiresAt - Date.now() < MIN_TOKEN_MS) {
      await this.session.refresh().catch(() => false);
    }
    return this.tokens.token ?? '';
  }
}
