import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import {
  ActivityItem, AttachmentItem, AttachmentList, CommentItem, PagedResult, PersonOption, UpdateItem, UploadResult,
} from '../../work-items/data/work-item.models';
import { SectionSource } from '../../work-items/shared/section-source';
import {
  LetterCounts, LetterDetail, LetterFollowUpRequest, LetterListItem, LetterMeta, LetterQuery, LetterVersionResponse, RegisterLetterRequest,
  RegisterLetterResponse, UpdateLetterRequest,
} from './correspondence.models';

/** Actions that take only the version and an optional reason. */
export type LetterReasonRoute = 'close' | 'cancel' | 'archive' | 'unarchive';

/** Typed client for /api/correspondence and its files (feature 10, 05-api). */
@Injectable({ providedIn: 'root' })
export class CorrespondenceApi implements SectionSource {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private url(path = ''): string { return `${this.base}/correspondence${path}`; }

  meta(): Observable<LetterMeta> { return this.http.get<LetterMeta>(this.url('/meta')); }
  list(q: LetterQuery): Observable<PagedResult<LetterListItem>> { return this.http.get<PagedResult<LetterListItem>>(this.url(), { params: letterParams(q) }); }
  counts(): Observable<LetterCounts> { return this.http.get<LetterCounts>(this.url('/counts')); }
  get(reference: string): Observable<LetterDetail> { return this.http.get<LetterDetail>(this.url(`/${encodeURIComponent(reference)}`)); }
  register(body: RegisterLetterRequest): Observable<RegisterLetterResponse> { return this.http.post<RegisterLetterResponse>(this.url(), body); }
  update(id: string, body: UpdateLetterRequest): Observable<LetterVersionResponse> { return this.http.put<LetterVersionResponse>(this.url(`/${id}`), body); }
  replyDeadline(id: string, replyRequired: boolean, replyDueDate: string | null, reason: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.put<LetterVersionResponse>(this.url(`/${id}/reply-deadline`), { replyRequired, replyDueDate, reason, version });
  }
  start(id: string, version: number): Observable<LetterVersionResponse> { return this.http.post<LetterVersionResponse>(this.url(`/${id}/start`), { version }); }
  withReason(id: string, route: LetterReasonRoute, reason: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/${route}`), { reason, version });
  }
  /** A reopened letter gets a new reply date, or the caller says that no reply is needed. */
  reopen(id: string, reason: string, replyDueDate: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/reopen`), { reason, replyDueDate, noReplyNeeded: !replyDueDate, version });
  }
  responsible(id: string, userId: string, reason: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.put<LetterVersionResponse>(this.url(`/${id}/responsible`), { userId, reason, version });
  }
  link(id: string, workItemId: string, taskId: string | null, version: number, confirm = false): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/link`), { workItemId, taskId, confirmAddToWorkItem: confirm, version });
  }
  approvers(id: string): Observable<PersonOption[]> { return this.http.get<PersonOption[]>(this.url(`/${id}/approvers`)); }
  submit(id: string, approverId: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/submit`), { approverId, version });
  }
  decide(id: string, decision: 'approve' | 'return', note: string | null, version: number): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/decide`), { decision, note, version });
  }
  recall(id: string, version: number): Observable<LetterVersionResponse> { return this.http.post<LetterVersionResponse>(this.url(`/${id}/recall`), { version }); }
  markSent(id: string, sentOn: string | null, finalAnswer: boolean | null, version: number): Observable<LetterVersionResponse> {
    return this.http.post<LetterVersionResponse>(this.url(`/${id}/sent`), { sentOn, finalAnswer, version });
  }
  followUp(id: string, body: LetterFollowUpRequest): Observable<{ taskId: string; taskReference: string }> {
    return this.http.post<{ taskId: string; taskReference: string }>(this.url(`/${id}/follow-up`), body);
  }
  activity(id: string, page = 1, pageSize = 30): Observable<PagedResult<ActivityItem>> {
    return this.http.get<PagedResult<ActivityItem>>(this.url(`/${id}/activity`), { params: { page, pageSize } });
  }
  forWorkItem(workItemId: string): Observable<LetterListItem[]> { return this.http.get<LetterListItem[]>(`${this.base}/work-items/${workItemId}/correspondence`); }
  forTask(taskId: string): Observable<LetterListItem[]> { return this.http.get<LetterListItem[]>(`${this.base}/tasks/${taskId}/correspondence`); }

  // ── files, shared with work items, tasks and reports; letters have no updates or comments ──
  updates(): Observable<PagedResult<UpdateItem>> { return of({ items: [], page: 1, pageSize: 20, totalCount: 0 }); }
  postUpdate(): Observable<UpdateItem> { return unsupported(); }
  comments(): Observable<PagedResult<CommentItem>> { return of({ items: [], page: 1, pageSize: 20, totalCount: 0 }); }
  addComment(): Observable<CommentItem> { return unsupported(); }
  editComment(): Observable<CommentItem> { return unsupported(); }
  deleteComment(): Observable<void> { return unsupported(); }
  mentionable(): Observable<PersonOption[]> { return of([]); }
  attachments(id: string, includeRemoved = false): Observable<AttachmentList> {
    return this.http.get<AttachmentList>(this.url(`/${id}/attachments`), { params: { includeRemoved } });
  }
  upload(id: string, file: File, description: string | null): Observable<HttpEvent<UploadResult>> {
    const form = new FormData();
    form.append('files', file, file.name);
    if (description) form.append('descriptions', description);
    return this.http.post<UploadResult>(this.url(`/${id}/attachments`), form, { reportProgress: true, observe: 'events' });
  }
  renameAttachment(id: string, attachmentId: string, name: string | null, description: string | null): Observable<AttachmentItem> {
    return this.http.patch<AttachmentItem>(this.url(`/${id}/attachments/${attachmentId}`), { name, description });
  }
  removeAttachment(id: string, attachmentId: string, reason: string): Observable<void> {
    return this.http.delete<void>(this.url(`/${id}/attachments/${attachmentId}`), { body: { reason } });
  }
  restoreAttachment(id: string, attachmentId: string): Observable<AttachmentItem> {
    return this.http.post<AttachmentItem>(this.url(`/${id}/attachments/${attachmentId}/restore`), {});
  }
  content(id: string, attachmentId: string, inline: boolean): Observable<Blob> {
    return this.http.get(this.url(`/${id}/attachments/${attachmentId}/content`), { params: inline ? { disposition: 'inline' } : {}, responseType: 'blob' });
  }
}

function unsupported(): Observable<never> { return throwError(() => new Error('Letters have no updates or comments.')); }

function letterParams(q: LetterQuery): HttpParams {
  let p = new HttpParams().set('tab', q.tab).set('page', q.page).set('pageSize', q.pageSize);
  if (q.type) p = p.set('type', q.type);
  if (q.status?.length) p = p.set('status', q.status.join(','));
  if (q.responsibleId) p = p.set('responsibleId', q.responsibleId);
  if (q.workItemId) p = p.set('workItemId', q.workItemId);
  if (q.from) p = p.set('from', q.from);
  if (q.to) p = p.set('to', q.to);
  if (q.overdue) p = p.set('overdue', true);
  if (q.archived) p = p.set('archived', true);
  if (q.q) p = p.set('q', q.q);
  if (q.sort) p = p.set('sort', q.sort);
  return p;
}
