import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../http/api-base-url';

export interface UserReferenceLite { id: string; fullNameEn: string; fullNameAr: string; }
/** availableFrom: first day the person is available again (yyyy-MM-dd); null = until switched back. */
export interface Availability { isAvailable: boolean; availableFrom: string | null; updatedAt: string | null; updatedBy: UserReferenceLite | null; }
export interface SetAvailabilityRequest { isAvailable: boolean; availableFrom: string | null; }
export interface UnavailableUser {
  userId: string; fullNameEn: string; fullNameAr: string; availableFrom: string | null; gender?: string | null; photoVersion?: string | null;
}

/** Availability (feature 03, 05-api §3). */
@Injectable({ providedIn: 'root' })
export class AvailabilityApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  mine(): Observable<Availability> { return this.http.get<Availability>(`${this.base}/me/availability`); }
  setMine(body: SetAvailabilityRequest): Observable<void> { return this.http.put<void>(`${this.base}/me/availability`, body); }
  setForUser(userId: string, body: SetAvailabilityRequest): Observable<void> {
    return this.http.put<void>(`${this.base}/users/${userId}/availability`, body);
  }
  unavailable(): Observable<UnavailableUser[]> { return this.http.get<UnavailableUser[]>(`${this.base}/availability/unavailable`); }
}
