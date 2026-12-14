import { TestBed } from '@angular/core/testing';
import { AuthStore } from './auth.store';
import { makeUser } from '../../testing/fixtures';

describe('AuthStore', () => {
  let store: AuthStore;
  beforeEach(() => (store = TestBed.inject(AuthStore)));

  it('starts signed out with no permissions', () => {
    expect(store.isAuthenticated()).toBe(false);
    expect(store.has('users.read')).toBe(false);
  });

  it('answers has / hasAll / hasAny from the user permissions', () => {
    store.setUser(makeUser(['users.read', 'roles.read']), '2030-01-01T00:00:00Z');
    expect(store.isAuthenticated()).toBe(true);
    expect(store.has('users.read')).toBe(true);
    expect(store.hasAll(['users.read', 'roles.read'])).toBe(true);
    expect(store.hasAll(['users.read', 'users.create'])).toBe(false);
    expect(store.hasAny(['users.create', 'roles.read'])).toBe(true);
    expect(store.hasAny([])).toBe(false);
    expect(store.sessionExpiresAt()).toBe(Date.parse('2030-01-01T00:00:00Z'));
  });

  it('patches and clears', () => {
    store.setUser(makeUser());
    store.patchUser({ mustChangePassword: true });
    expect(store.mustChangePassword()).toBe(true);
    store.clear();
    expect(store.user()).toBeNull();
    expect(store.sessionExpiresAt()).toBeNull();
  });
});
