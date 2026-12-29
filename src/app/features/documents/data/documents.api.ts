import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import {
  ActivityItem, AddDocumentVersionResponse, ChangeDocumentLevelRequest, CreateDocumentFromAttachmentRequest, CreateDocumentRequest, CreateDocumentResponse,
  DeleteDocumentRequest, DocumentCounts, DocumentDeletePreview, DocumentDetail, DocumentLinkKind, DocumentListItem, DocumentMeta, DocumentPeopleOptions,
  DocumentQuery, DocumentSavedResponse, LinkDocumentRequest, PagedResult, RecordDocuments, SetDocumentPeopleRequest, UpdateDocumentRequest,
} from './document.models';

/** Actions that take only a reason and the row version. */
export type DocumentReasonRoute = 'hold' | 'release' | 'archive' | 'unarchive';

const RECORD_PATH: Record<DocumentLinkKind, string> = { work_item: 'work-items', task: 'tasks', report: 'reports', correspondence: 'correspondence' };

/** Typed client for /api/documents (feature 11, 05-api). */
@Injectable({ providedIn: 'root' })
export class DocumentsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private url(path = ''): string { return `${this.base}/documents${path}`; }

  meta(): Observable<DocumentMeta> { return this.http.get<DocumentMeta>(this.url('/meta')); }
  list(q: DocumentQuery): Observable<PagedResult<DocumentListItem>> { return this.http.get<PagedResult<DocumentListItem>>(this.url(), { params: documentParams(q) }); }
  counts(): Observable<DocumentCounts> { return this.http.get<DocumentCounts>(this.url('/counts')); }
  get(reference: string): Observable<DocumentDetail> { return this.http.get<DocumentDetail>(this.url(`/${encodeURIComponent(reference)}`)); }
  activity(id: string, page = 1, pageSize = 30): Observable<PagedResult<ActivityItem>> {
    return this.http.get<PagedResult<ActivityItem>>(this.url(`/${id}/activity`), { params: { page, pageSize } });
  }
  /** The first 100 documents of a record the person can open; the header says how many there are in all. */
  forRecord(kind: DocumentLinkKind, recordId: string): Observable<RecordDocuments> {
    return this.http.get<DocumentListItem[]>(`${this.base}/${RECORD_PATH[kind]}/${recordId}/documents`, { observe: 'response' }).pipe(map((r) => {
      const items = r.body ?? [];
      return { items, total: Math.max(Number(r.headers.get('X-Total-Count')) || 0, items.length) };
    }));
  }
  /** People who can be named, and how many are on the record. */
  people(q: string, link: { kind: DocumentLinkKind; id: string } | null, documentId?: string | null): Observable<DocumentPeopleOptions> {
    let p = new HttpParams();
    if (q) p = p.set('q', q);
    if (link) p = p.set('linkKind', link.kind).set('linkId', link.id);
    // An existing document: whoever may change its people can search, also without documents.create.
    if (documentId) p = p.set('documentId', documentId);
    return this.http.get<DocumentPeopleOptions>(this.url('/people'), { params: p });
  }

  // ── files ──
  create(data: CreateDocumentRequest, file: File): Observable<HttpEvent<CreateDocumentResponse>> {
    const form = new FormData();
    form.append('data', JSON.stringify(data));
    form.append('file', file, file.name);
    return this.http.post<CreateDocumentResponse>(this.url(), form, { reportProgress: true, observe: 'events' });
  }
  createFromAttachment(body: CreateDocumentFromAttachmentRequest): Observable<CreateDocumentResponse> {
    return this.http.post<CreateDocumentResponse>(this.url('/from-attachment'), body);
  }
  /** `basedOn` is the newest version the person saw, withdrawn ones included. */
  addVersion(id: string, basedOn: number, note: string | null, file: File): Observable<HttpEvent<AddDocumentVersionResponse>> {
    const form = new FormData();
    form.append('basedOn', String(basedOn));
    if (note) form.append('note', note);
    form.append('file', file, file.name);
    return this.http.post<AddDocumentVersionResponse>(this.url(`/${id}/versions`), form, { reportProgress: true, observe: 'events' });
  }
  content(id: string, number: number, inline: boolean): Observable<Blob> {
    return this.http.get(this.url(`/${id}/versions/${number}/content`), { params: inline ? { disposition: 'inline' } : {}, responseType: 'blob' });
  }

  // ── changes ──
  update(id: string, body: UpdateDocumentRequest): Observable<DocumentSavedResponse> { return this.http.put<DocumentSavedResponse>(this.url(`/${id}`), body); }
  link(id: string, body: LinkDocumentRequest): Observable<DocumentSavedResponse> { return this.http.post<DocumentSavedResponse>(this.url(`/${id}/link`), body); }
  setPeople(id: string, body: SetDocumentPeopleRequest): Observable<DocumentSavedResponse> {
    return this.http.put<DocumentSavedResponse>(this.url(`/${id}/people`), body);
  }
  changeLevel(id: string, body: ChangeDocumentLevelRequest): Observable<DocumentSavedResponse> {
    return this.http.put<DocumentSavedResponse>(this.url(`/${id}/confidentiality`), body);
  }
  approve(id: string, number: number, version: number): Observable<DocumentSavedResponse> {
    return this.http.post<DocumentSavedResponse>(this.url(`/${id}/versions/${number}/approve`), { version });
  }
  unapprove(id: string, number: number, reason: string, version: number): Observable<DocumentSavedResponse> {
    return this.http.post<DocumentSavedResponse>(this.url(`/${id}/versions/${number}/unapprove`), { reason, version });
  }
  withdraw(id: string, number: number, reason: string, version: number): Observable<DocumentSavedResponse> {
    return this.http.post<DocumentSavedResponse>(this.url(`/${id}/versions/${number}/withdraw`), { reason, version });
  }
  withReason(id: string, route: DocumentReasonRoute, reason: string, version: number): Observable<DocumentSavedResponse> {
    return this.http.post<DocumentSavedResponse>(this.url(`/${id}/${route}`), { reason, version });
  }
  deletePreview(id: string): Observable<DocumentDeletePreview> { return this.http.get<DocumentDeletePreview>(this.url(`/${id}/delete-preview`)); }
  delete(id: string, body: DeleteDocumentRequest): Observable<void> { return this.http.delete<void>(this.url(`/${id}`), { body }); }
}

function documentParams(q: DocumentQuery): HttpParams {
  let p = new HttpParams().set('tab', q.tab).set('page', q.page).set('pageSize', q.pageSize);
  if (q.categoryId) p = p.set('categoryId', q.categoryId);
  if (q.linkedTo) p = p.set('linkedTo', q.linkedTo);
  if (q.workItemId) p = p.set('workItemId', q.workItemId);
  if (q.onHold) p = p.set('onHold', true);
  if (q.approved) p = p.set('approved', true);
  if (q.from) p = p.set('from', q.from);
  if (q.to) p = p.set('to', q.to);
  if (q.archived) p = p.set('archived', true);
  if (q.q) p = p.set('q', q.q);
  if (q.sort) p = p.set('sort', q.sort);
  return p;
}
