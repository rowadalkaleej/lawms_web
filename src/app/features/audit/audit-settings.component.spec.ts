import { TestBed } from '@angular/core/testing';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { LanguageService } from '../../core/i18n/language.service';
import { makeUser } from '../../testing/fixtures';
import { AdminApi } from '../admin/admin.api';
import { AuditApi } from './audit.api';
import { AuditEventSetting, AuditSettings } from './audit.models';
import { AuditSettingsComponent } from './audit-settings.component';

const none = { roles: [], users: [], actorSupervisors: false };
const event = (action: string, isSecurity: boolean, isEnabled = true): AuditEventSetting => ({
  action, module: 'Identity', labelEn: action, labelAr: action, isSecurity, isCritical: false, isEnabled, recipients: none, recipientsAreDefault: true,
});
const settings: AuditSettings = {
  events: [event('LoginFailed', true), event('UserUpdated', false)],
  retention: [{ module: 'Identity', labelEn: 'Users', labelAr: 'المستخدمون', retentionDays: 730, minimumDays: 730 }],
  supervisions: [],
};

describe('AuditSettingsComponent', () => {
  const setEnabled = vi.fn(() => of(undefined));

  beforeEach(() => {
    setEnabled.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuditApi, useValue: { settings: () => of(settings), setEnabled } },
        { provide: AdminApi, useValue: { roles: () => of([]) } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['audit.configure']));
  });

  it('shows security events as always on and saves the others', async () => {
    const fixture = TestBed.createComponent(AuditSettingsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    const toggles = fixture.debugElement.queryAll(By.directive(MatSlideToggle));
    // Security events have no switch, only an "Always on" label.
    expect(toggles.length).toBe(1);
    expect((toggles[0].componentInstance as MatSlideToggle).disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('li[data-event="LoginFailed"] [data-testid="event-always-on"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Security');

    (toggles[0].nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(setEnabled).toHaveBeenCalledWith('UserUpdated', false);
  });
});
