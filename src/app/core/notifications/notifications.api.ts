import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PagedResult } from '../../features/admin/admin.models';
import { API_BASE_URL } from '../http/api-base-url';
import {
  ActionPolicy, ActionPolicyRequest, AdminPendingAction, EmailDelivery, EmailDeliveryFilter, EmailDeliverySummary, NonWorkingDay,
  NotificationCatalog, NotificationItem, PendingAction, PreferenceChange, PreferencesView, TypeSettings, TypeSettingsRequest, UnreadCount,
  WorkingDay, WorkingTime,
} from './notifications.models';

export interface ListQuery { unreadOnly?: boolean; category?: string | null; page?: number; pageSize?: number; }

/** Feature 04 REST calls (05-api §1–§6, 09 §8). */
@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  // ── mine ──
  list(q: ListQuery = {}): Observable<PagedResult<NotificationItem>> {
    let params = new HttpParams().set('page', q.page ?? 1).set('pageSize', q.pageSize ?? 20);
    if (q.unreadOnly) params = params.set('unreadOnly', true);
    if (q.category) params = params.set('category', q.category);
    return this.http.get<PagedResult<NotificationItem>>(`${this.base}/notifications`, { params });
  }
  unreadCount(): Observable<UnreadCount> { return this.http.get<UnreadCount>(`${this.base}/notifications/unread-count`); }
  markRead(id: string, read = true): Observable<void> {
    return this.http.post<void>(`${this.base}/notifications/${id}/${read ? 'read' : 'unread'}`, null);
  }
  readAll(category: string | null = null): Observable<void> { return this.http.post<void>(`${this.base}/notifications/read-all`, { category }); }
  readByLink(link: string): Observable<{ marked: number }> { return this.http.post<{ marked: number }>(`${this.base}/notifications/read-by-link`, { link }); }
  delete(id: string): Observable<void> { return this.http.delete<void>(`${this.base}/notifications/${id}`); }
  actions(): Observable<PendingAction[]> { return this.http.get<PendingAction[]>(`${this.base}/notifications/actions`); }
  catalog(): Observable<NotificationCatalog> { return this.http.get<NotificationCatalog>(`${this.base}/notifications/catalog`); }

  // ── preferences: mine (userId null) or another person's ──
  preferences(userId: string | null): Observable<PreferencesView> { return this.http.get<PreferencesView>(this.prefs(userId)); }
  setPreferences(userId: string | null, changes: PreferenceChange[]): Observable<PreferencesView> {
    return this.http.put<PreferencesView>(this.prefs(userId), changes);
  }
  setEmailPause(userId: string | null, paused: boolean): Observable<PreferencesView> {
    return this.http.put<PreferencesView>(`${this.prefs(userId)}/email-pause`, { paused });
  }
  resetPreferences(userId: string | null): Observable<PreferencesView> { return this.http.post<PreferencesView>(`${this.prefs(userId)}/reset`, null); }

  // ── organisation settings ──
  types(): Observable<TypeSettings[]> { return this.http.get<TypeSettings[]>(`${this.base}/admin/notifications/types`); }
  setType(type: string, body: TypeSettingsRequest): Observable<TypeSettings> {
    return this.http.put<TypeSettings>(`${this.base}/admin/notifications/types/${encodeURIComponent(type)}`, body);
  }
  resetType(type: string): Observable<TypeSettings> {
    return this.http.post<TypeSettings>(`${this.base}/admin/notifications/types/${encodeURIComponent(type)}/reset`, null);
  }
  policies(): Observable<ActionPolicy[]> { return this.http.get<ActionPolicy[]>(`${this.base}/admin/notifications/action-policies`); }
  setPolicy(priority: string, body: ActionPolicyRequest): Observable<ActionPolicy> {
    return this.http.put<ActionPolicy>(`${this.base}/admin/notifications/action-policies/${priority}`, body);
  }
  openActions(): Observable<AdminPendingAction[]> { return this.http.get<AdminPendingAction[]>(`${this.base}/admin/notifications/actions`); }
  workingTime(): Observable<WorkingTime> { return this.http.get<WorkingTime>(`${this.base}/admin/notifications/working-time`); }
  setWorkingTime(timeZone: string, week: WorkingDay[]): Observable<WorkingTime> {
    return this.http.put<WorkingTime>(`${this.base}/admin/notifications/working-time`, { timeZone, week });
  }
  addNonWorkingDay(day: NonWorkingDay): Observable<WorkingTime> {
    return this.http.post<WorkingTime>(`${this.base}/admin/notifications/working-time/non-working-days`, day);
  }
  removeNonWorkingDay(date: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/admin/notifications/working-time/non-working-days/${date}`);
  }

  // ── email delivery log ──
  deliveries(f: EmailDeliveryFilter, page: number, pageSize: number): Observable<PagedResult<EmailDelivery>> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    for (const [k, v] of Object.entries(f)) if (v) params = params.set(k, v);
    return this.http.get<PagedResult<EmailDelivery>>(`${this.base}/admin/notifications/deliveries`, { params });
  }
  deliverySummary(): Observable<EmailDeliverySummary> {
    return this.http.get<EmailDeliverySummary>(`${this.base}/admin/notifications/deliveries/summary`);
  }
  resend(id: string): Observable<void> { return this.http.post<void>(`${this.base}/admin/notifications/deliveries/${id}/resend`, null); }

  private prefs(userId: string | null): string {
    return userId ? `${this.base}/users/${userId}/notification-preferences` : `${this.base}/notifications/preferences`;
  }
}
