import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../http/api-base-url';

export interface LookupItem { id: string; code: string; nameEn: string; nameAr: string; color: string | null; sortOrder: number; isSystem: boolean; isActive: boolean; }
export interface SystemValue { code: string; nameEn: string; nameAr: string; color: string | null; order: number; }
export interface LookupListMeta { key: string; nameEn: string; nameAr: string; }
/** GET /api/lookups: active values of every list + fixed system values; `version` is the ETag. */
export interface LookupBundle {
  lists: Record<string, LookupItem[]>;
  system: Record<string, SystemValue[]>;
  listsMeta: LookupListMeta[];
  version: string;
}
export interface LookupItemFields { nameEn: string; nameAr: string; color: string | null; }
export interface CreateLookupItemRequest extends LookupItemFields { code: string | null; }

/** Configuration lists (feature 03, 05-api §4). */
@Injectable({ providedIn: 'root' })
export class LookupsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** With `etag`, the API answers 304 when nothing changed (HttpClient reports that as an error with status 304). */
  bundle(etag?: string): Observable<HttpResponse<LookupBundle>> {
    const headers = etag ? new HttpHeaders({ 'If-None-Match': `"${etag}"` }) : undefined;
    return this.http.get<LookupBundle>(`${this.base}/lookups`, { headers, observe: 'response' });
  }
  /** Every value of one list, inactive ones too (configuration.manage). */
  list(listKey: string): Observable<LookupItem[]> { return this.http.get<LookupItem[]>(`${this.base}/lookups/${listKey}`); }
  create(listKey: string, body: CreateLookupItemRequest): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.base}/lookups/${listKey}`, body);
  }
  update(listKey: string, id: string, body: LookupItemFields): Observable<void> {
    return this.http.put<void>(`${this.base}/lookups/${listKey}/${id}`, body);
  }
  setActive(listKey: string, id: string, active: boolean): Observable<void> {
    return this.http.post<void>(`${this.base}/lookups/${listKey}/${id}/${active ? 'activate' : 'deactivate'}`, null);
  }
  reorder(listKey: string, ids: string[]): Observable<void> { return this.http.put<void>(`${this.base}/lookups/${listKey}/order`, { ids }); }
}
