import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from './auth.store';
import { makeUser } from '../../testing/fixtures';
import { HasAnyPermissionDirective, HasPermissionDirective } from './has-permission.directive';

@Component({
  imports: [HasPermissionDirective, HasAnyPermissionDirective],
  template: `
    <span *lawmsHasPermission="'users.create'; else denied" id="create">create</span>
    <ng-template #denied><span id="denied">denied</span></ng-template>
    <span *lawmsHasAnyPermission="['roles.read', 'users.read']" id="any">any</span>
  `,
})
class HostComponent {}

describe('permission directives', () => {
  it('show, hide and switch to the else template as permissions change', async () => {
    const store = TestBed.inject(AuthStore);
    const fixture = TestBed.createComponent(HostComponent);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(el.querySelector('#create')).toBeNull();
    expect(el.querySelector('#denied')).not.toBeNull();
    expect(el.querySelector('#any')).toBeNull();

    store.setUser(makeUser(['users.create', 'users.read']));
    await fixture.whenStable();
    expect(el.querySelector('#create')).not.toBeNull();
    expect(el.querySelector('#denied')).toBeNull();
    expect(el.querySelector('#any')).not.toBeNull();
  });
});
