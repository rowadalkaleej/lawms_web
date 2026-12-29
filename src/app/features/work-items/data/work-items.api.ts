import { HttpClient, HttpEvent, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import {
  ActivityItem, AttachmentItem, AttachmentList, CloseWorkItemRequest, CloseWorkItemResponse, CommentItem, CreateWorkItemRequest,
  CreateWorkItemResponse, DeleteWorkItemRequest, DeletedRecordDetail, DeletedRecordItem, MyClosureRequest, PagedResult, PersonOption,
  SetPeopleRequest, UpdateItem, UpdateKind, UpdateWorkItemRequest, UploadResult, VersionResponse, WorkItemCounts, WorkItemDetail,
  WorkItemListItem, WorkItemMeta, WorkItemQuery, WorkItemSettings,
} from './work-item.models';

export type StatusAction = 'start' | 'hold' | 'resume' | 'cancel' | 'reopen';

/** Typed client for /api/work-items (05-api), attachments (09 §8), archive and delete (11 §5). */
@Injectable({ providedIn: 'root' })
export class WorkItemsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private url(path = ''): string { return `${this.base}/work-items${path}`; }

  meta(): Observable<WorkItemMeta> { return this.http.get<WorkItemMeta>(this.url('/meta')); }

  list(q: WorkItemQuery): Observable<PagedResult<WorkItemListItem>> {
    return this.http.get<PagedResult<WorkItemListItem>>(this.url(), { params: listParams(q, true) });
  }
  counts(q: WorkItemQuery): Observable<WorkItemCounts> {
    return this.http.get<WorkItemCounts>(this.url('/counts'), { params: listParams(q, false) });
  }

  /** The detail; with `etag` the API may answer 304 (HttpClient reports it as an error with status 304). */
  get(reference: string, etag?: string | null): Observable<HttpResponse<WorkItemDetail>> {
    const headers = etag ? new HttpHeaders({ 'If-None-Match': etag }) : undefined;
    return this.http.get<WorkItemDetail>(this.url(`/${encodeURIComponent(reference)}`), { headers, observe: 'response' });
  }
  create(body: CreateWorkItemRequest): Observable<CreateWorkItemResponse> { return this.http.post<CreateWorkItemResponse>(this.url(), body); }
  update(id: string, body: UpdateWorkItemRequest): Observable<VersionResponse> { return this.http.put<VersionResponse>(this.url(`/${id}`), body); }
  status(id: string, action: StatusAction, version: number, reason?: string | null): Observable<VersionResponse> {
    return this.http.post<VersionResponse>(this.url(`/${id}/${action}`), { reason: reason ?? null, version });
  }
  close(id: string, body: CloseWorkItemRequest): Observable<CloseWorkItemResponse> {
    return this.http.post<CloseWorkItemResponse>(this.url(`/${id}/close`), body);
  }
  closureApprovers(id: string): Observable<PersonOption[]> { return this.http.get<PersonOption[]>(this.url(`/${id}/closure-approvers`)); }
  decideClosure(id: string, decision: 'approve' | 'reject', note: string | null): Observable<void> {
    return this.http.post<void>(this.url(`/${id}/closure-request/${decision}`), { note });
  }
  withdrawClosure(id: string): Observable<void> { return this.http.post<void>(this.url(`/${id}/closure-request/withdraw`), {}); }
  myClosureRequests(): Observable<MyClosureRequest[]> { return this.http.get<MyClosureRequest[]>(this.url('/closure-requests/mine')); }
  transfer(id: string, newOwnerId: string, reason: string, version: number): Observable<VersionResponse> {
    return this.http.post<VersionResponse>(this.url(`/${id}/transfer`), { newOwnerId, reason, version });
  }
  setPeople(id: string, body: SetPeopleRequest): Observable<VersionResponse> { return this.http.put<VersionResponse>(this.url(`/${id}/people`), body); }
  setConfidentiality(id: string, confidentiality: string, reason: string | null, version: number, people: { memberIds: string[]; onlyMe: boolean }): Observable<VersionResponse> {
    return this.http.put<VersionResponse>(this.url(`/${id}/confidentiality`), { confidentiality, reason, version, ...people });
  }

  activity(id: string, page = 1, pageSize = 50): Observable<PagedResult<ActivityItem>> {
    return this.http.get<PagedResult<ActivityItem>>(this.url(`/${id}/activity`), { params: { page, pageSize } });
  }
  updates(id: string, page = 1, pageSize = 20): Observable<PagedResult<UpdateItem>> {
    return this.http.get<PagedResult<UpdateItem>>(this.url(`/${id}/updates`), { params: { page, pageSize } });
  }
  postUpdate(id: string, kind: UpdateKind, body: string): Observable<UpdateItem> { return this.http.post<UpdateItem>(this.url(`/${id}/updates`), { kind, body }); }
  requestUpdate(id: string, message: string | null): Observable<void> { return this.http.post<void>(this.url(`/${id}/update-requests`), { message }); }
  comments(id: string, page = 1, pageSize = 100): Observable<PagedResult<CommentItem>> {
    return this.http.get<PagedResult<CommentItem>>(this.url(`/${id}/comments`), { params: { page, pageSize } });
  }
  addComment(id: string, body: string, mentionedUserIds: string[]): Observable<CommentItem> {
    return this.http.post<CommentItem>(this.url(`/${id}/comments`), { body, mentionedUserIds });
  }
  editComment(id: string, commentId: string, body: string, mentionedUserIds: string[]): Observable<CommentItem> {
    return this.http.put<CommentItem>(this.url(`/${id}/comments/${commentId}`), { body, mentionedUserIds });
  }
  deleteComment(id: string, commentId: string): Observable<void> { return this.http.delete<void>(this.url(`/${id}/comments/${commentId}`)); }
  mentionable(id: string, q: string): Observable<PersonOption[]> { return this.http.get<PersonOption[]>(this.url(`/${id}/mentionable`), { params: { q } }); }

  archive(id: string, reason: string | null, version: number): Observable<VersionResponse> {
    return this.http.post<VersionResponse>(this.url(`/${id}/archive`), { reason, version });
  }
  unarchive(id: string, reason: string | null, version: number): Observable<VersionResponse> {
    return this.http.post<VersionResponse>(this.url(`/${id}/unarchive`), { reason, version });
  }
  delete(id: string, body: DeleteWorkItemRequest): Observable<void> { return this.http.delete<void>(this.url(`/${id}`), { body }); }

  // Attachments (09 §8)
  attachments(id: string, includeRemoved = false): Observable<AttachmentList> {
    return this.http.get<AttachmentList>(this.url(`/${id}/attachments`), { params: { includeRemoved } });
  }
  /** One file per request, so each file has its own progress, cancel and result. */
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
  /** The file as a blob (the access token goes in the header, never in a URL). */
  content(id: string, attachmentId: string, inline: boolean): Observable<Blob> {
    return this.http.get(this.url(`/${id}/attachments/${attachmentId}/content`), {
      params: inline ? { disposition: 'inline' } : {}, responseType: 'blob',
    });
  }

  // People picker (A12)
  people(q: string, permission: string | null = 'work_items.read', take = 20): Observable<PersonOption[]> {
    return this.http.get<PersonOption[]>(`${this.base}/people`, { params: { q, take, ...(permission ? { permission } : {}) } });
  }

  // Settings (03-design §12)
  settings(): Observable<WorkItemSettings> { return this.http.get<WorkItemSettings>(`${this.base}/admin/work-item-settings`); }
  saveSettings(body: Omit<WorkItemSettings, 'updatedAt' | 'updatedBy'>): Observable<WorkItemSettings> {
    return this.http.put<WorkItemSettings>(`${this.base}/admin/work-item-settings`, body);
  }

  // Deleted records (11 §5)
  deletedRecords(q: { q?: string; from?: string; to?: string; page: number; pageSize: number }): Observable<PagedResult<DeletedRecordItem>> {
    let params = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
    if (q.q) params = params.set('q', q.q);
    if (q.from) params = params.set('from', q.from);
    if (q.to) params = params.set('to', q.to);
    return this.http.get<PagedResult<DeletedRecordItem>>(`${this.base}/admin/deleted-records`, { params });
  }
  deletedRecord(id: string): Observable<DeletedRecordDetail> { return this.http.get<DeletedRecordDetail>(`${this.base}/admin/deleted-records/${id}`); }
}

function listParams(q: WorkItemQuery, withTab: boolean): HttpParams {
  let p = new HttpParams();
  if (withTab) p = p.set('tab', q.tab).set('page', q.page).set('pageSize', q.pageSize);
  if (withTab && q.sort) p = p.set('sort', q.sort);
  if (q.q) p = p.set('q', q.q);
  for (const v of q.categoryId ?? []) p = p.append('categoryId', v);
  for (const v of q.status ?? []) p = p.append('status', v);
  for (const v of q.priority ?? []) p = p.append('priority', v);
  for (const v of q.confidentiality ?? []) p = p.append('confidentiality', v);
  if (q.ownerId) p = p.set('ownerId', q.ownerId);
  if (q.dueFrom) p = p.set('dueFrom', q.dueFrom);
  if (q.dueTo) p = p.set('dueTo', q.dueTo);
  if (q.closedFrom) p = p.set('closedFrom', q.closedFrom);
  if (q.closedTo) p = p.set('closedTo', q.closedTo);
  if (q.overdue) p = p.set('overdue', true);
  return p;
}
