import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../http/api-base-url';

/** Stored sizes on the API (09-revision §2.4). */
export type PhotoSize = 96 | 320 | 1080;

/** Smallest stored size that stays sharp at `cssPixels` on this screen. */
export function photoSizeFor(cssPixels: number, devicePixelRatio = 1): PhotoSize {
  const px = cssPixels * Math.max(1, devicePixelRatio);
  return px <= 96 ? 96 : px <= 320 ? 320 : 1080;
}

/** Most pictures kept as object URLs at once; the oldest is revoked past this. */
const MAX_ENTRIES = 200;

/**
 * Loads profile pictures through HttpClient (feature 02, 06-frontend §1): the access token lives in
 * memory only, so an <img src> to the API could not authenticate (rule P8). Each picture is fetched
 * once per user + version and kept as an object URL; a new version is a new key, so nothing goes stale.
 */
@Injectable({ providedIn: 'root' })
export class UserPhotoService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly cache = new Map<string, Promise<string | null>>();

  /**
   * Object URL of the picture in the stored size for `size` (96, 320 or 1080; feature 02 revision 1), or null
   * when it cannot be loaded (404, network): callers fall back silently.
   */
  load(userId: string, version: string, size: PhotoSize = 320): Promise<string | null> {
    const key = `${userId}:${version}:${size}`;
    const hit = this.cache.get(key);
    if (hit) {
      // Re-insert to keep the map in least-recently-used order.
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const request = firstValueFrom(
      this.http.get(`${this.base}/users/${encodeURIComponent(userId)}/photo`, { params: { v: version, size }, responseType: 'blob' }),
    ).then(
      (blob) => URL.createObjectURL(blob),
      () => {
        this.cache.delete(key); // let a later render try again
        return null;
      },
    );
    this.cache.set(key, request);
    this.trim();
    return request;
  }

  /** Drops every cached picture of a user (after upload / remove of the signed-in user's own picture). */
  forget(userId: string): void {
    for (const [key, entry] of [...this.cache]) {
      if (key.startsWith(`${userId}:`)) {
        this.cache.delete(key);
        void entry.then((url) => url && URL.revokeObjectURL(url));
      }
    }
  }

  private trim(): void {
    while (this.cache.size > MAX_ENTRIES) {
      const [oldest, entry] = this.cache.entries().next().value as [string, Promise<string | null>];
      this.cache.delete(oldest);
      void entry.then((url) => url && URL.revokeObjectURL(url));
    }
  }
}
