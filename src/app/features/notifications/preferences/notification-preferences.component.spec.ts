import { TestBed } from '@angular/core/testing';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { LanguageService } from '../../../core/i18n/language.service';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { ChannelState, PreferencesView } from '../../../core/notifications/notifications.models';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { Subject } from 'rxjs';
import { NotificationPreferencesComponent } from './notification-preferences.component';

const st = (enabled: boolean, reason = 'catalog_default', editable = true): ChannelState => ({ enabled, reason, editable, defaultEnabled: enabled });
const view = (): PreferencesView => ({
  emailPaused: false, hasEmail: true,
  categories: [{
    key: 'access', labelEn: 'Access', labelAr: 'الصلاحيات', types: [
      { type: 'access.roles_changed', labelEn: 'Roles', labelAr: 'أدوار', descriptionEn: 'd', descriptionAr: 'd', inApp: st(true), email: st(false) },
      { type: 'access.job_title_changed', labelEn: 'Title', labelAr: 'مسمى', descriptionEn: 'd', descriptionAr: 'd', inApp: st(true), email: st(true, 'locked', false) },
    ],
  }, {
    key: 'account_security', labelEn: 'Security', labelAr: 'الأمان', types: [
      { type: 'account.password_changed', labelEn: 'Password', labelAr: 'كلمة', descriptionEn: 'd', descriptionAr: 'd', inApp: st(true), email: st(true, 'mandatory', false) },
    ],
  }],
});

describe('NotificationPreferencesComponent', () => {
  let setPreferences: ReturnType<typeof vi.fn>;

  async function render() {
    setPreferences = vi.fn(() => of(view()));
    TestBed.configureTestingModule({
      providers: [
        { provide: NotificationsApi, useValue: { preferences: () => of(view()), setPreferences } },
        { provide: NotificationsStore, useValue: { preferencesChanged$: new Subject<void>() } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    const f = TestBed.createComponent(NotificationPreferencesComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f;
  }

  it('shows mandatory channels as "Always on" and locked ones disabled with a reason', async () => {
    const f = await render();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('tr[data-type="account.password_changed"] [data-channel=email] [data-testid=always-on]')).not.toBeNull();
    const lockedCell = el.querySelector('tr[data-type="access.job_title_changed"] [data-channel=email]')!;
    expect(lockedCell.textContent).toContain('Set by your administrator');
    const toggles = f.debugElement.queryAll(By.directive(MatSlideToggle)).map((d) => d.componentInstance as MatSlideToggle);
    expect(toggles.filter((t) => t.disabled).length).toBe(1);
  });

  it('shows the category "all" box as mixed and sends one request for it', async () => {
    const f = await render();
    const boxes = f.debugElement.queryAll(By.directive(MatCheckbox));
    // Access: in-app all on; email: only one editable (off) -> "off". Security: in-app on, email has none editable.
    const accessEmail = boxes[1].componentInstance as MatCheckbox;
    expect(accessEmail.checked).toBe(false);
    const accessInApp = boxes[0].componentInstance as MatCheckbox;
    expect(accessInApp.checked).toBe(true);
    (boxes[1].nativeElement.querySelector('input') as HTMLInputElement).click();
    await f.whenStable();
    expect(setPreferences).toHaveBeenCalledTimes(1);
    expect(setPreferences).toHaveBeenCalledWith(null, [{ type: 'access.roles_changed', channel: 'email', enabled: true }]);
  });

  it('puts the switch back when the API refuses', async () => {
    const f = await render();
    setPreferences.mockReturnValueOnce(throwError(() => new ApiError(409, 'Notification.ChannelLocked')));
    const toggle = f.debugElement.queryAll(By.directive(MatSlideToggle))[1];
    (toggle.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect((toggle.componentInstance as MatSlideToggle).checked).toBe(false);
  });
});
