import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language.service';
import { UserRoleChange } from '../admin.models';
import { RoleChangePreviewComponent } from './role-change-preview.component';

const manager = { id: 'r1', name: 'manager', nameEn: 'Manager', nameAr: 'مدير' };
const employee = { id: 'r2', name: 'employee', nameEn: 'Employee', nameAr: 'موظف' };

@Component({
  imports: [RoleChangePreviewComponent],
  template: `<lawms-role-change-preview [changes]="changes()" [single]="single()" [wouldRemoveLastAdmin]="last()" />`,
})
class HostComponent {
  readonly changes = signal<UserRoleChange[]>([]);
  readonly single = signal(false);
  readonly last = signal(false);
}

describe('RoleChangePreviewComponent', () => {
  beforeEach(() => TestBed.inject(LanguageService).set('en'));

  function render(setup: (h: HostComponent) => void) {
    const fixture = TestBed.createComponent(HostComponent);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists only the people whose roles change, with + and −', () => {
    const el = render((h) => h.changes.set([
      { user: { id: 'u1', fullNameEn: 'User One', fullNameAr: 'مستخدم ١', gender: 'female' }, added: [manager], removed: [employee] },
      { user: { id: 'u2', fullNameEn: 'User Two', fullNameAr: 'مستخدم ٢' }, added: [], removed: [] },
    ]));
    const rows = el.querySelectorAll('li');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('User One');
    expect(rows[0].querySelector('lawms-avatar')?.getAttribute('data-avatar')).toBe('default');
    expect(rows[0].querySelector('.add')?.textContent).toContain('+ Manager');
    expect(rows[0].querySelector('.rem')?.textContent).toContain('− Employee');
    expect(el.textContent).toContain('1 employees would change');
  });

  it('says so when nothing changes, and warns about the last administrator', () => {
    expect(render((h) => h.changes.set([])).textContent).toContain('Nobody');
    const el = render((h) => {
      h.changes.set([{ user: { id: 'u1', fullNameEn: 'User One', fullNameAr: 'x' }, added: [], removed: [manager] }]);
      h.last.set(true);
    });
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });
});
