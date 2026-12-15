import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { LanguageService } from '../core/i18n/language.service';
import { NotificationsStore } from '../core/notifications/notifications.store';
import { NotificationBellComponent } from './notification-bell.component';
import { Viewport } from './viewport';

function fakeStore(unread: number, actions: number) {
  return {
    unread: signal(unread), actionCount: signal(actions), latest: signal([]), actions: signal([]), announcement: signal(''), pulse: signal(0),
    created$: new Subject(), read$: new Subject(), markAllRead: vi.fn(), open: vi.fn(),
  };
}

describe('NotificationBellComponent', () => {
  function render(unread: number, actions: number, phone = false) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NotificationsStore, useValue: fakeStore(unread, actions) },
        { provide: Viewport, useValue: { phone: signal(phone), rail: signal(false) } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    const f = TestBed.createComponent(NotificationBellComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('caps the unread badge at 99+', () => {
    const el = render(140, 0);
    const badge = el.querySelector('[data-testid=bell-badge]')!;
    expect(badge.textContent?.trim()).toBe('99+');
    expect(badge.classList.contains('red')).toBe(false);
    expect(el.querySelector('[data-testid=bell]')!.getAttribute('aria-label')).toContain('140 unread');
  });

  it('shows waiting actions in red first', () => {
    const badge = render(5, 2).querySelector('[data-testid=bell-badge]')!;
    expect(badge.textContent?.trim()).toBe('2');
    expect(badge.classList.contains('red')).toBe(true);
  });

  it('has no badge when there is nothing new', () => {
    expect(render(0, 0).querySelector('[data-testid=bell-badge]')).toBeNull();
  });

  it('opens the notifications page on phones instead of a menu', () => {
    const bell = render(1, 0, true).querySelector('[data-testid=bell]')!;
    expect(bell.tagName).toBe('A');
    expect(bell.getAttribute('href')).toBe('/notifications');
  });
});
