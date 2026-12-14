import { Injectable } from '@angular/core';

/**
 * Holds the access token in memory only (R5, R6): never localStorage, sessionStorage,
 * cookies, IndexedDB, URLs or logs. A page reload loses it; the bootstrap restores the
 * session with one silent refresh (the refresh token is an httpOnly cookie the SPA never sees).
 */
@Injectable({ providedIn: 'root' })
export class TokenStorage {
  #token: string | null = null;
  #expiresAt = 0;
  #version = 0;

  set(token: string, expiresAt: string | number): void {
    this.#token = token;
    this.#expiresAt = typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt);
    this.#version++;
  }

  clear(): void {
    this.#token = null;
    this.#expiresAt = 0;
    this.#version++;
  }

  get token(): string | null {
    return this.#token;
  }

  get expiresAt(): number {
    return this.#expiresAt;
  }

  /** Changes on every set / clear; lets a waiting refresh see that another tab already refreshed. */
  get version(): number {
    return this.#version;
  }

  toJSON(): string {
    return '[TokenStorage]';
  }
}
