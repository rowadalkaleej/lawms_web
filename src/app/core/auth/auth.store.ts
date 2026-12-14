import { Injectable, computed, signal } from '@angular/core';
import { Me } from './auth.models';
import { Permission } from './permissions';

/** The signed-in user and their permissions, as signals. */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly _user = signal<Me | null>(null);
  private readonly _sessionExpiresAt = signal<number | null>(null);

  readonly user = this._user.asReadonly();
  readonly sessionExpiresAt = this._sessionExpiresAt.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly permissions = computed(() => new Set(this._user()?.permissions ?? []));
  readonly mustChangePassword = computed(() => this._user()?.mustChangePassword ?? false);
  readonly initial = computed(() => (this._user()?.firstNameAr || this._user()?.firstNameEn || '?').slice(0, 1));

  setUser(user: Me | null, sessionExpiresAt?: string | number | null): void {
    this._user.set(user);
    if (sessionExpiresAt !== undefined) {
      this._sessionExpiresAt.set(sessionExpiresAt === null ? null : new Date(sessionExpiresAt).getTime());
    }
  }

  patchUser(patch: Partial<Me>): void {
    const current = this._user();
    if (current) this._user.set({ ...current, ...patch });
  }

  clear(): void {
    this._user.set(null);
    this._sessionExpiresAt.set(null);
  }

  has(permission: Permission | string): boolean {
    return this.permissions().has(permission);
  }

  hasAll(permissions: readonly (Permission | string)[]): boolean {
    return permissions.every((p) => this.has(p));
  }

  hasAny(permissions: readonly (Permission | string)[]): boolean {
    return permissions.some((p) => this.has(p));
  }
}
