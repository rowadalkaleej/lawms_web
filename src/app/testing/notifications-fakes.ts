import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { NotificationItem } from '../core/notifications/notifications.models';
import { ActionsMessage, CreatedMessage, ReadMessage } from '../core/notifications/notifications.models';

/** Test-only stand-in for the SignalR channel. */
export function fakeRealtime() {
  return {
    connected: signal(false),
    created$: new Subject<CreatedMessage>(),
    read$: new Subject<ReadMessage>(),
    actions$: new Subject<ActionsMessage>(),
    preferences$: new Subject<void>(),
    reconnected$: new Subject<void>(),
    start: async (): Promise<void> => undefined,
    stop: async (): Promise<void> => undefined,
  };
}

export function makeNotification(patch: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 'n1', type: 'account.password_changed', category: 'account_security', title: 'Your password was changed', body: 'Body',
    link: '/profile', isHighPriority: false, isRead: false, createdAtUtc: new Date().toISOString(), readAtUtc: null, actor: null, ...patch,
  };
}
