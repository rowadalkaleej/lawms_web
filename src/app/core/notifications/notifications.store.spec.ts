import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { LanguageService } from '../i18n/language.service';
import { fakeRealtime, makeNotification } from '../../testing/notifications-fakes';
import { makeUser } from '../../testing/fixtures';
import { NotificationsApi } from './notifications.api';
import { NotificationsRealtime } from './notifications.realtime';
import { NotificationsStore, POLL_MS } from './notifications.store';

describe('NotificationsStore', () => {
  let realtime: ReturnType<typeof fakeRealtime> & { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
  let api: Record<string, ReturnType<typeof vi.fn>>;

  function setup(): NotificationsStore {
    realtime = { ...fakeRealtime(), start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
    api = {
      unreadCount: vi.fn(() => of({ count: 2, actionCount: 1 })),
      list: vi.fn(() => of({ items: [makeNotification({ id: 'a' }), makeNotification({ id: 'b', link: '/admin/audit/7' })], page: 1, pageSize: 10, totalCount: 2 })),
      actions: vi.fn(() => of([])),
      readAll: vi.fn(() => of(undefined)),
      markRead: vi.fn(() => of(undefined)),
      readByLink: vi.fn(() => of({ marked: 1 })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: NotificationsRealtime, useValue: realtime },
        { provide: NotificationsApi, useValue: api },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    const store = TestBed.inject(NotificationsStore);
    TestBed.inject(AuthStore).setUser(makeUser());
    TestBed.tick();
    return store;
  }

  afterEach(() => vi.useRealTimers());

  it('starts on sign-in, loads counts and stops on sign-out', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    expect(realtime.start).toHaveBeenCalled();
    expect(store.unread()).toBe(0 + 2);
    TestBed.inject(AuthStore).clear();
    TestBed.tick();
    expect(realtime.stop).toHaveBeenCalled();
    expect(store.latest()).toEqual([]);
  });

  it('drops an answer that arrives after sign-out', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    let answer!: (v: unknown) => void;
    api['list'].mockReturnValue({ subscribe: (o: { next: (v: unknown) => void; complete: () => void }) => {
      answer = (v) => { o.next(v); o.complete(); };
      return { unsubscribe: () => undefined };
    } } as never);
    const pending = store.loadLatest();
    TestBed.inject(AuthStore).clear();
    TestBed.tick();
    answer({ items: [makeNotification({ id: 'old-user' })], page: 1, pageSize: 10, totalCount: 1 });
    await pending;
    expect(store.latest()).toEqual([]);
  });

  it('adds a pushed notification at the top and takes the server count', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    realtime.created$.next({ notification: makeNotification({ id: 'new', title: 'Roles changed' }), unreadCount: 3 });
    expect(store.latest()[0].id).toBe('new');
    expect(store.unread()).toBe(3);
    expect(store.announcement()).toContain('Roles changed');
  });

  it('marks read when another tab reads all', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    realtime.read$.next({ ids: null, unreadCount: 0 });
    expect(store.latest().every((n) => n.isRead)).toBe(true);
    expect(store.unread()).toBe(0);
  });

  it('puts things back when "mark all as read" fails', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    api['readAll'].mockReturnValueOnce(throwError(() => new Error('down')));
    await expect(store.markAllRead()).rejects.toThrow();
    expect(store.unread()).toBe(2);
    expect(store.latest().some((n) => !n.isRead)).toBe(true);
  });

  it('polls every minute while the live channel is down and stops when it is back', async () => {
    vi.useFakeTimers();
    setup();
    await vi.advanceTimersByTimeAsync(0);
    const calls = api['unreadCount'].mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(api['unreadCount'].mock.calls.length).toBe(calls + 1);
    realtime.connected.set(true);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);
    expect(api['unreadCount'].mock.calls.length).toBe(calls + 1);
  });

  it('marks notifications about a record read when that record is opened', async () => {
    const store = setup();
    await vi.waitFor(() => expect(store.latest().length).toBe(2));
    await TestBed.inject(Router).navigateByUrl('/admin/audit/7?tab=x');
    expect(api['readByLink']).toHaveBeenCalledWith('/admin/audit/7');
    expect(store.latest().find((n) => n.id === 'b')?.isRead).toBe(true);
    api['readByLink'].mockClear();
    await TestBed.inject(Router).navigateByUrl('/somewhere-else');
    expect(api['readByLink']).not.toHaveBeenCalled();
  });
});
