import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { UserPhotoService } from '../../../core/avatar/user-photo.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { makeUser } from '../../../testing/fixtures';
import { AdminApi } from '../admin.api';
import { RoleListItem, UserDetail, UserRoleItem } from '../admin.models';
import { UserDetailComponent } from './user-detail.component';

const role = (id: string, name: string): RoleListItem => ({
  id, name, nameEn: name, nameAr: name, descriptionEn: null, descriptionAr: null, isSystem: true, isActive: true, memberCount: 1, permissionCount: 1,
});
const user: UserDetail = {
  id: 'u2', email: 'two@rais.test', fullNameEn: 'User Two', fullNameAr: 'مستخدم', jobTitleEn: 'Lawyer', jobTitleAr: 'محامٍ', jobTitleId: 't1',
  roles: [], isActive: true, isLockedOut: false, lastLoginAt: null, firstNameEn: 'User', lastNameEn: 'Two', firstNameAr: 'م', lastNameAr: 'ت',
  phoneNumber: null, preferredLanguage: 'ar', mustChangePassword: false, createdAt: '2026-12-01T00:00:00Z', lockoutEnd: null, isAvailable: false, availableFrom: null,
};
const userRoles: UserRoleItem[] = [
  { id: 'r1', name: 'employee', nameEn: 'employee', nameAr: 'employee', source: 'job_title' },
  { id: 'r2', name: 'reviewer', nameEn: 'reviewer', nameAr: 'reviewer', source: 'direct' },
];

describe('UserDetailComponent roles', () => {
  const setUserRoles = vi.fn(() => of(undefined));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UserPhotoService, useValue: { load: () => Promise.resolve(null) } },
        {
          provide: AdminApi,
          useValue: {
            user: () => of(user), userRoles: () => of(userRoles), roles: () => of([role('r1', 'employee'), role('r2', 'reviewer'), role('r3', 'manager')]),
            setUserRoles,
          },
        },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['users.read', 'roles.read', 'roles.assign_to_user', 'roles.remove_from_user']));
  });

  it('locks the roles that come from the job title and saves only direct roles', async () => {
    const fixture = TestBed.createComponent(UserDetailComponent);
    fixture.componentRef.setInput('id', 'u2');
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // Open the access tab content (tabs render lazily): call the component state directly.
    const cmp = fixture.componentInstance as unknown as { fromTitle(id: string): boolean; selectedRoles(): Set<string>; toggleRole(id: string, on: boolean): void; saveRoles(): Promise<void> };
    expect(cmp.fromTitle('r1')).toBe(true);
    expect(cmp.fromTitle('r2')).toBe(false);
    expect([...cmp.selectedRoles()]).toEqual(['r2']);
    expect(el.querySelector('[data-testid=availability-chip]')?.textContent).toContain('Not available');

    cmp.toggleRole('r3', true);
    await cmp.saveRoles();
    expect(setUserRoles).toHaveBeenCalledWith('u2', ['r2', 'r3']);
  });
});
