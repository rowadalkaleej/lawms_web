import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import {
  ActivityItem, AttachmentItem, AttachmentList, CommentItem, UpdateItem, UpdateKind, UploadResult,
} from '../../work-items/data/work-item.models';
import { SectionSource } from '../../work-items/shared/section-source';
import {
  BoardQuery, CalendarEventDetail, CalendarRange, CreateTaskRequest, CreateTaskResponse, EventRequest, PagedResult, PersonOption,
  RecurrenceRequest, TaskBoard, TaskCounts, TaskDetail, TaskListItem, TaskMeta, TaskQuery, TaskReviewers, TaskSettings,
  TaskVersionResponse, UpdateTaskRequest,
} from './task.models';

/** Status routes of POST /api/tasks/{id}/{route} (05-api §2.3). */
export type TaskStatusRoute = 'start' | 'complete' | 'withdraw-review' | 'resume' | 'hold' | 'cancel' | 'reopen' | 'release';

/** Typed client for /api/tasks, task files and /api/calendar (feature 06, 05-api). */
@Injectable({ providedIn: 'root' })
export class TasksApi implements SectionSource {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private url(path = ''): string { return `${this.base}/tasks${path}`; }

  meta(): Observable<TaskMeta> { return this.http.get<TaskMeta>(this.url('/meta')); }
  list(q: TaskQuery): Observable<PagedResult<TaskListItem>> { return this.http.get<PagedResult<TaskListItem>>(this.url(), { params: listParams(q, true) }); }
  counts(q: TaskQuery): Observable<TaskCounts> { return this.http.get<TaskCounts>(this.url('/counts'), { params: listParams(q, false) }); }
  board(q: BoardQuery, column?: string, after = 0): Observable<TaskBoard> {
    let p = new HttpParams().set('scope', q.scope);
    if (q.q) p = p.set('q', q.q);
    if (q.priority?.length) p = p.set('priority', q.priority.join(','));
    if (q.workItemId) p = p.set('workItemId', q.workItemId);
    if (q.showOnHold) p = p.set('showOnHold', true);
    if (column) p = p.set('column', column).set('after', after);
    return this.http.get<TaskBoard>(this.url('/board'), { params: p });
  }
  get(reference: string): Observable<TaskDetail> { return this.http.get<TaskDetail>(this.url(`/${encodeURIComponent(reference)}`)); }
  create(body: CreateTaskRequest): Observable<CreateTaskResponse> { return this.http.post<CreateTaskResponse>(this.url(), body); }
  update(id: string, body: UpdateTaskRequest): Observable<TaskVersionResponse> { return this.http.put<TaskVersionResponse>(this.url(`/${id}`), body); }
  status(id: string, route: TaskStatusRoute, version: number, reason: string | null = null, actualHours: number | null = null): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/${route}`), { version, reason, actualHours });
  }
  submitReview(id: string, note: string | null, version: number, reviewerId: string | null = null, confirm = false): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/submit-review`), { reviewerId, note, version, confirmAddToWorkItem: confirm });
  }
  review(id: string, decision: 'approve' | 'changes', note: string | null, version: number): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/review`), { decision, note, version });
  }
  assign(id: string, assigneeId: string | null, reason: string | null, version: number, confirm = false): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/assign`), { assigneeId, reason, version, confirmAddToWorkItem: confirm });
  }
  reviewer(id: string, requiresReview: boolean, reviewerId: string | null, version: number, confirm = false): Observable<TaskVersionResponse> {
    return this.http.put<TaskVersionResponse>(this.url(`/${id}/reviewer`), { requiresReview, reviewerId, version, confirmAddToWorkItem: confirm });
  }
  deadline(id: string, dueDate: string | null, reason: string | null, version: number): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/deadline`), { dueDate, reason, version });
  }
  participants(id: string, userIds: string[], version: number, confirm = false): Observable<TaskVersionResponse> {
    return this.http.put<TaskVersionResponse>(this.url(`/${id}/participants`), { userIds, version, confirmAddToWorkItem: confirm });
  }
  effort(id: string, estimatedHours: number | null, actualHours: number | null, version: number): Observable<TaskVersionResponse> {
    return this.http.put<TaskVersionResponse>(this.url(`/${id}/effort`), { estimatedHours, actualHours, version });
  }
  addLine(id: string, text: string): Observable<unknown> { return this.http.post(this.url(`/${id}/checklist`), { text }); }
  updateLine(id: string, itemId: string, body: { text?: string | null; done?: boolean | null }): Observable<unknown> {
    return this.http.put(this.url(`/${id}/checklist/${itemId}`), { text: body.text ?? null, done: body.done ?? null });
  }
  removeLine(id: string, itemId: string): Observable<void> { return this.http.delete<void>(this.url(`/${id}/checklist/${itemId}`)); }
  reorder(id: string, itemIds: string[]): Observable<void> { return this.http.put<void>(this.url(`/${id}/checklist/order`), { itemIds }); }
  activity(id: string, page = 1, pageSize = 50): Observable<PagedResult<ActivityItem>> {
    return this.http.get<PagedResult<ActivityItem>>(this.url(`/${id}/activity`), { params: { page, pageSize } });
  }
  reviewers(id: string): Observable<TaskReviewers> { return this.http.get<TaskReviewers>(this.url(`/${id}/reviewers`)); }
  series(id: string, r: RecurrenceRequest, applyTemplate = true): Observable<unknown> {
    return this.http.put(this.url(`/${id}/series`), { ...r, applyTemplateFromThisTask: applyTemplate });
  }
  stopSeries(id: string): Observable<unknown> { return this.http.post(this.url(`/${id}/series/stop`), {}); }
  archive(id: string, reason: string | null, version: number): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/archive`), { reason, version });
  }
  unarchive(id: string, reason: string | null, version: number): Observable<TaskVersionResponse> {
    return this.http.post<TaskVersionResponse>(this.url(`/${id}/unarchive`), { reason, version });
  }
  delete(id: string, reason: string, confirmReference: string, password: string, kpiHistory: 'keep' | 'remove' = 'keep'): Observable<void> {
    return this.http.post<void>(this.url(`/${id}/delete`), { reason, confirmReference, password, kpiHistory });
  }
  forWorkItem(workItemId: string, status?: string[]): Observable<TaskListItem[]> {
    const params: Record<string, string> = status?.length ? { status: status.join(',') } : {};
    return this.http.get<TaskListItem[]>(`${this.base}/work-items/${workItemId}/tasks`, { params });
  }
  /** People who can open tasks (assignee, participants, reviewer pickers). */
  people(q: string, take = 20): Observable<PersonOption[]> {
    return this.http.get<PersonOption[]>(`${this.base}/people`, { params: { q, permission: 'tasks.read', take } });
  }
  settings(): Observable<TaskSettings> { return this.http.get<TaskSettings>(`${this.base}/admin/task-settings`); }
  saveSettings(body: Omit<TaskSettings, 'updatedAt' | 'updatedBy'>): Observable<TaskSettings> {
    return this.http.put<TaskSettings>(`${this.base}/admin/task-settings`, body);
  }

  // ── sections (updates, comments, files) ──
  updates(id: string, page = 1, pageSize = 20): Observable<PagedResult<UpdateItem>> {
    return this.http.get<PagedResult<UpdateItem>>(this.url(`/${id}/updates`), { params: { page, pageSize } });
  }
  postUpdate(id: string, kind: UpdateKind, body: string): Observable<UpdateItem> { return this.http.post<UpdateItem>(this.url(`/${id}/updates`), { kind, body }); }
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

  // ── calendar ──
  calendar(from: string, to: string, scope = 'mine', kinds?: string[]): Observable<CalendarRange> {
    let p = new HttpParams().set('from', from).set('to', to).set('scope', scope);
    if (kinds?.length) p = p.set('kinds', kinds.join(','));
    return this.http.get<CalendarRange>(`${this.base}/calendar`, { params: p });
  }
  event(id: string): Observable<CalendarEventDetail> { return this.http.get<CalendarEventDetail>(`${this.base}/calendar/events/${id}`); }
  verifiers(workItemId: string | null): Observable<PersonOption[]> {
    return this.http.get<PersonOption[]>(`${this.base}/calendar/verifiers`, { params: workItemId ? { workItemId } : {} });
  }
  createEvent(body: EventRequest): Observable<{ id: string; version: number; addedToWorkItem: unknown[] }> {
    return this.http.post<{ id: string; version: number; addedToWorkItem: unknown[] }>(`${this.base}/calendar/events`, body);
  }
  updateEvent(id: string, body: EventRequest): Observable<{ version: number; verificationReset: boolean }> {
    return this.http.put<{ version: number; verificationReset: boolean }>(`${this.base}/calendar/events/${id}`, body);
  }
  cancelEvent(id: string, reason: string | null, version: number): Observable<unknown> {
    return this.http.post(`${this.base}/calendar/events/${id}/cancel`, { reason, version });
  }
  verifyEvent(id: string, decision: 'verify' | 'reject', note: string | null, version: number): Observable<unknown> {
    return this.http.post(`${this.base}/calendar/events/${id}/verify`, { decision, note, version });
  }
}

export function listParams(q: TaskQuery, withScope: boolean): HttpParams {
  let p = new HttpParams();
  if (withScope) p = p.set('scope', q.scope).set('page', q.page).set('pageSize', q.pageSize);
  if (withScope && q.sort) p = p.set('sort', q.sort);
  if (withScope && q.archived) p = p.set('archived', true);
  if (q.q) p = p.set('q', q.q);
  if (q.status?.length) p = p.set('status', q.status.join(','));
  if (q.priority?.length) p = p.set('priority', q.priority.join(','));
  if (q.typeId?.length) p = p.set('typeId', q.typeId.join(','));
  if (q.workItemId) p = p.set('workItemId', q.workItemId);
  if (q.assigneeId) p = p.set('assigneeId', q.assigneeId);
  if (q.dueFrom) p = p.set('dueFrom', q.dueFrom);
  if (q.dueTo) p = p.set('dueTo', q.dueTo);
  if (q.noDueDate) p = p.set('noDueDate', true);
  if (q.categoryId?.length) p = p.set('categoryId', q.categoryId.join(','));
  if (q.overdue) p = p.set('overdue', true);
  if (q.unassigned) p = p.set('unassigned', true);
  if (q.dueWithin !== undefined) p = p.set('dueWithin', q.dueWithin);
  if (q.completedFrom) p = p.set('completedFrom', q.completedFrom);
  if (q.completedTo) p = p.set('completedTo', q.completedTo);
  return p;
}
