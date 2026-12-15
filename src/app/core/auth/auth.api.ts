import { HttpClient, HttpContext, HttpContextToken, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../http/api-base-url';
import { AuthResponse, Me, SessionItem, UpdateMyProfileRequest } from './auth.models';

/** Marks requests the auth interceptor must leave alone (no bearer, no refresh-and-retry). */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

/** Calls that carry the httpOnly refresh cookie: credentials + the CSRF header (R7). */
const cookieCall = () => ({
  withCredentials: true,
  headers: new HttpHeaders({ 'X-LAWMS-CSRF': '1' }),
  context: new HttpContext().set(SKIP_AUTH, true),
});

/** Signed-in calls that also read or clear the refresh cookie: bearer token + cookie + CSRF header. */
const signedInCookieCall = () => ({
  withCredentials: true,
  headers: new HttpHeaders({ 'X-LAWMS-CSRF': '1' }),
});

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_BASE_URL)}/auth`;

  /** Login sets the refresh cookie, so it is sent with credentials too. */
  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/login`, { email, password }, cookieCall());
  }

  refresh(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/refresh-token`, null, cookieCall());
  }

  logout(): Observable<void> {
    return this.http.post<void>(`${this.base}/logout`, null, signedInCookieCall());
  }

  logoutEverywhere(): Observable<void> {
    return this.http.post<void>(`${this.base}/logout-everywhere`, null, signedInCookieCall());
  }

  forgotPassword(email: string): Observable<void> {
    return this.http.post<void>(`${this.base}/forgot-password`, { email }, { context: new HttpContext().set(SKIP_AUTH, true) });
  }

  resetPassword(email: string, token: string, newPassword: string): Observable<void> {
    return this.http.post<void>(
      `${this.base}/reset-password`,
      { email, token, newPassword },
      { context: new HttpContext().set(SKIP_AUTH, true) },
    );
  }

  /** Returns a new access token for this session; the API ends every other session (R12). */
  changePassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.base}/change-password`, { currentPassword, newPassword }, signedInCookieCall());
  }

  me(): Observable<Me> {
    return this.http.get<Me>(`${this.base}/me`);
  }

  updateMe(request: UpdateMyProfileRequest): Observable<void> {
    return this.http.put<void>(`${this.base}/me`, request);
  }

  /** Upload or replace your picture (feature 02, 05-api). */
  /** The original picture plus the square chosen in the crop editor (feature 02 revision 1); the API cuts and encodes it. */
  uploadPhoto(file: Blob, fileName = 'photo', crop?: { x: number; y: number; size: number; rotate: number }): Observable<{ photoVersion: string }> {
    const body = new FormData();
    body.append('file', file, fileName);
    if (crop) body.append('crop', JSON.stringify(crop));
    return this.http.put<{ photoVersion: string }>(`${this.base}/me/photo`, body);
  }

  removePhoto(): Observable<void> {
    return this.http.delete<void>(`${this.base}/me/photo`);
  }

  sessions(): Observable<SessionItem[]> {
    return this.http.get<SessionItem[]>(`${this.base}/sessions`);
  }

  revokeSession(familyId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/sessions/${familyId}`);
  }
}
