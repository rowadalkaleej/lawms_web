import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import { PendingAction } from '../../../core/notifications/notifications.models';
import {
  ForwardRoutingRequest, HistoryKind, InboxCounts, InboxMeta, InboxQuery, InboxRow, InboxSettings, PagedResult, RoutingChainDto, RoutingDetail,
  RoutingHistoryRow, RoutingOptions, RoutingPreview, RoutingPurpose, SendRoutingRequest, SendRoutingResponse, SentRow, SubjectKind,
} from './inbox.models';

/** Where each kind of record keeps its routing history in the API. */
const RECORD_PATH: Record<HistoryKind, string> = { work_item: 'work-items', task: 'tasks', correspondence: 'correspondence', document: 'documents' };

/** Recipient actions: POST /api/routings/{id}/{route}. */
export type RoutingActionRoute = 'acknowledge' | 'start' | 'mark-read' | 'complete' | 'return' | 'cancel';

/** Typed client for /api/inbox, /api/routings and the record history calls (feature 07, 05-api). */
@Injectable({ providedIn: 'root' })
export class InboxApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private meta$: Observable<InboxMeta> | null = null;
  private readonly optionsCache = new Map<string, { at: number; value: Observable<RoutingOptions> }>();

  /** Cached for the session; the settings page drops it after a save. */
  meta(): Observable<InboxMeta> {
    this.meta$ ??= this.http.get<InboxMeta>(`${this.base}/inbox/meta`).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.meta$;
  }
  dropMeta(): void { this.meta$ = null; }

  list(q: InboxQuery): Observable<PagedResult<InboxRow>> {
    let p = new HttpParams().set('tab', q.tab).set('page', q.page).set('pageSize', q.pageSize);
    for (const x of q.purpose ?? []) p = p.append('purpose', x);
    for (const x of q.priority ?? []) p = p.append('priority', x);
    if (q.kind) p = p.set('kind', q.kind);
    if (q.overdue) p = p.set('overdue', true);
    if (q.q) p = p.set('q', q.q);
    if (q.sort) p = p.set('sort', q.sort);
    return this.http.get<PagedResult<InboxRow>>(`${this.base}/inbox`, { params: p });
  }
  sent(q: { purpose?: RoutingPurpose; kind?: SubjectKind; q?: string; page: number; pageSize: number }): Observable<PagedResult<SentRow>> {
    let p = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
    if (q.purpose) p = p.set('purpose', q.purpose);
    if (q.kind) p = p.set('kind', q.kind);
    if (q.q) p = p.set('q', q.q);
    return this.http.get<PagedResult<SentRow>>(`${this.base}/inbox/sent`, { params: p });
  }
  counts(): Observable<InboxCounts> { return this.http.get<InboxCounts>(`${this.base}/inbox/counts`); }
  /** Reviews & approvals tab: my open pending actions of the review kinds (07 C7). */
  reviews(kinds: readonly string[]): Observable<PendingAction[]> {
    return this.http.get<PendingAction[]>(`${this.base}/notifications/actions`, { params: { kinds: kinds.join(',') } });
  }

  /** Shared for a few seconds: the record header button and the delegation banner ask at the same time. */
  options(kind: SubjectKind, id: string, fresh = false): Observable<RoutingOptions> {
    const key = `${kind}:${id}`;
    const hit = this.optionsCache.get(key);
    if (!fresh && hit && Date.now() - hit.at < 3000) return hit.value;
    const value = this.http.get<RoutingOptions>(`${this.base}/routings/options`, { params: { subjectKind: kind, subjectId: id } })
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    this.optionsCache.set(key, { at: Date.now(), value });
    if (this.optionsCache.size > 20) this.optionsCache.delete(this.optionsCache.keys().next().value!);
    return value;
  }
  preview(kind: SubjectKind, id: string, purpose: RoutingPurpose, recipientIds: string[]): Observable<RoutingPreview> {
    return this.http.post<RoutingPreview>(`${this.base}/routings/preview`, { subjectKind: kind, subjectId: id, purpose, recipientIds });
  }
  send(body: SendRoutingRequest): Observable<SendRoutingResponse> { return this.http.post<SendRoutingResponse>(`${this.base}/routings`, body); }
  forward(id: string, body: ForwardRoutingRequest): Observable<SendRoutingResponse> {
    return this.http.post<SendRoutingResponse>(`${this.base}/routings/${id}/forward`, body);
  }
  get(reference: string): Observable<RoutingDetail> { return this.http.get<RoutingDetail>(`${this.base}/routings/${encodeURIComponent(reference)}`); }
  chain(id: string): Observable<RoutingChainDto> { return this.http.get<RoutingChainDto>(`${this.base}/routings/${id}/chain`); }
  act(id: string, route: RoutingActionRoute, version: number, text: string | null = null): Observable<{ version: number }> {
    const body = route === 'complete' ? { version, response: text } : { version, reason: text };
    return this.http.post<{ version: number }>(`${this.base}/routings/${id}/${route}`, body);
  }

  history(kind: HistoryKind, id: string, page = 1, pageSize = 10, includeTasks = false): Observable<PagedResult<RoutingHistoryRow>> {
    let p = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (includeTasks && kind === 'work_item') p = p.set('includeTasks', true);
    return this.http.get<PagedResult<RoutingHistoryRow>>(`${this.base}/${RECORD_PATH[kind]}/${id}/routings`, { params: p });
  }

  settings(): Observable<InboxSettings> { return this.http.get<InboxSettings>(`${this.base}/admin/inbox-settings`); }
  saveSettings(body: Omit<InboxSettings, 'updatedAt' | 'updatedBy'>): Observable<InboxSettings> {
    return this.http.put<InboxSettings>(`${this.base}/admin/inbox-settings`, body);
  }
}
