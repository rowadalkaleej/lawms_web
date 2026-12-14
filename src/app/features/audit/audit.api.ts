import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../core/http/api-base-url';
import { PagedResult, UserReference } from '../admin/admin.models';
import { AuditFilter, AuditLogDetail, AuditLogItem, AuditScope, AuditSettings, AuditSupervision, SetRecipientsRequest } from './audit.models';
import { rangeToUtc } from './audit-filter';

const PATHS: Record<AuditScope, string> = { all: 'audit/logs', own: 'audit/me', supervised: 'audit/supervised' };

/** Audit log and settings (feature 03, 05-api §5). */
@Injectable({ providedIn: 'root' })
export class AuditApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  search(scope: AuditScope, f: AuditFilter, page: number, pageSize: number): Observable<PagedResult<AuditLogItem>> {
    const params = this.params(f).set('page', page).set('pageSize', pageSize);
    return this.http.get<PagedResult<AuditLogItem>>(`${this.base}/${PATHS[scope]}`, { params });
  }
  get(id: string): Observable<AuditLogDetail> { return this.http.get<AuditLogDetail>(`${this.base}/audit/logs/${id}`); }
  export(f: AuditFilter): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/audit/logs/export`, { params: this.params(f), responseType: 'blob', observe: 'response' });
  }
  supervisedEmployees(): Observable<UserReference[]> { return this.http.get<UserReference[]>(`${this.base}/audit/supervised/employees`); }

  settings(): Observable<AuditSettings> { return this.http.get<AuditSettings>(`${this.base}/audit/settings`); }
  setEnabled(action: string, isEnabled: boolean): Observable<void> {
    return this.http.put<void>(`${this.base}/audit/settings/events/${action}`, { isEnabled });
  }
  setRecipients(action: string, body: SetRecipientsRequest): Observable<void> {
    return this.http.put<void>(`${this.base}/audit/settings/events/${action}/recipients`, body);
  }
  setRetention(module: string, retentionDays: number | null): Observable<void> {
    return this.http.put<void>(`${this.base}/audit/settings/retention/${module}`, { retentionDays });
  }
  supervisions(): Observable<AuditSupervision[]> { return this.http.get<AuditSupervision[]>(`${this.base}/audit/settings/supervisions`); }
  setSupervision(supervisorId: string, employeeIds: string[]): Observable<void> {
    return this.http.put<void>(`${this.base}/audit/settings/supervisions/${supervisorId}`, { employeeIds });
  }
  testAlert(): Observable<void> { return this.http.post<void>(`${this.base}/audit/settings/test-alert`, null); }

  private params(f: AuditFilter): HttpParams {
    const { from, to } = rangeToUtc(f.from, f.to);
    let p = new HttpParams().set('from', from).set('to', to);
    const extra: (keyof AuditFilter)[] = ['userId', 'employeeId', 'module', 'action', 'outcome', 'entityName', 'entityId', 'search'];
    for (const k of extra) {
      const v = f[k]?.trim();
      if (v) p = p.set(k, v);
    }
    return p;
  }
}
