import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import {
  ActivityItem, AttachmentItem, AttachmentList, CommentItem, PagedResult, PersonOption, UpdateItem, UploadResult,
} from '../../work-items/data/work-item.models';
import { SectionSource } from '../../work-items/shared/section-source';
import {
  ApprovalHistoryItem, CreateReportRequest, CreateReportResponse, FollowUpRequest, ReportCounts, ReportDeletePreview, ReportDetail, ReportLevel,
  ReportListItem, ReportMeta, ReportQuery, ReportSettings, ReportTemplateDetail, ReportTemplateListItem, ReportVersionDetail, ReportVersionItem,
  ReportVersionResponse, SaveTemplateRequest, SectionSaved, SubmitOptions,
} from './report.models';

/** Typed client for /api/reports, report files, /api/report-templates and /api/report-settings (feature 09, 05-api). */
@Injectable({ providedIn: 'root' })
export class ReportsApi implements SectionSource {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private url(path = ''): string { return `${this.base}/reports${path}`; }

  meta(): Observable<ReportMeta> { return this.http.get<ReportMeta>(this.url('/meta')); }
  list(q: ReportQuery): Observable<PagedResult<ReportListItem>> { return this.http.get<PagedResult<ReportListItem>>(this.url(), { params: reportParams(q) }); }
  counts(): Observable<ReportCounts> { return this.http.get<ReportCounts>(this.url('/counts')); }
  get(reference: string): Observable<ReportDetail> { return this.http.get<ReportDetail>(this.url(`/${encodeURIComponent(reference)}`)); }
  create(body: CreateReportRequest): Observable<CreateReportResponse> { return this.http.post<CreateReportResponse>(this.url(), body); }
  update(id: string, body: { title: string; addressedTo: string | null; reportTypeId: string; dueDate: string | null; version: number }): Observable<ReportVersionResponse> {
    return this.http.patch<ReportVersionResponse>(this.url(`/${id}`), body);
  }
  saveSection(id: string, key: string, body: string | null, version: number): Observable<SectionSaved> {
    return this.http.put<SectionSaved>(this.url(`/${id}/sections/${encodeURIComponent(key)}`), { body, version });
  }
  saveRecommendations(id: string, items: { id: string | null; text: string }[], version: number): Observable<{ version: number }> {
    return this.http.put<{ version: number }>(this.url(`/${id}/recommendations`), { items, version });
  }
  people(id: string, contributorIds: string[], readerIds: string[], version: number, confirm = false): Observable<ReportVersionResponse> {
    return this.http.put<ReportVersionResponse>(this.url(`/${id}/people`), { contributorIds, readerIds, version, confirmAddToWorkItem: confirm });
  }
  author(id: string, userId: string, reason: string | null, version: number, confirm = false): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/author`), { userId, reason, version, confirmAddToWorkItem: confirm });
  }
  level(id: string, level: ReportLevel, reason: string | null, version: number, readerIds: string[], onlyMe: boolean, confirm = false): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/confidentiality`), { level, reason, version, readerIds, onlyMe, confirmAddToWorkItem: confirm });
  }
  submitOptions(id: string): Observable<SubmitOptions> { return this.http.get<SubmitOptions>(this.url(`/${id}/submit/options`)); }
  submit(id: string, approvers: Record<number, string>, version: number, confirm = false, askForApproval = false): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/submit`), { approvers, version, confirmAddToWorkItem: confirm, askForApproval });
  }
  finalise(id: string, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/finalise`), { version }); }
  decide(id: string, decision: 'approve' | 'return', note: string | null, version: number): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/decide`), { decision, note, version });
  }
  recall(id: string, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/recall`), { version }); }
  changeApprover(id: string, userId: string, version: number, confirm = false): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/approver`), { userId, version, confirmAddToWorkItem: confirm });
  }
  history(id: string): Observable<ApprovalHistoryItem[]> { return this.http.get<ApprovalHistoryItem[]>(this.url(`/${id}/approval-history`)); }
  revise(id: string, reason: string | null, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/revise`), { reason, version }); }
  discardRevision(id: string, version: number): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/discard-revision`), { version });
  }
  issue(id: string, issuedOn: string | null, distributeTo: string[], message: string | null, version: number): Observable<ReportVersionResponse> {
    return this.http.post<ReportVersionResponse>(this.url(`/${id}/issue`), { issuedOn, distributeTo, message, version });
  }
  distribute(id: string, userIds: string[], message: string | null): Observable<{ sent: number; refused: unknown[] }> {
    return this.http.post<{ sent: number; refused: unknown[] }>(this.url(`/${id}/distribute`), { userIds, message });
  }
  cancel(id: string, reason: string | null, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/cancel`), { reason, version }); }
  versions(id: string): Observable<ReportVersionItem[]> { return this.http.get<ReportVersionItem[]>(this.url(`/${id}/versions`)); }
  version(id: string, n: number): Observable<ReportVersionDetail> { return this.http.get<ReportVersionDetail>(this.url(`/${id}/versions/${n}`)); }
  followUp(id: string, recommendationId: string, body: FollowUpRequest): Observable<{ taskId: string; taskReference: string }> {
    return this.http.post<{ taskId: string; taskReference: string }>(this.url(`/${id}/recommendations/${recommendationId}/follow-up`), body);
  }
  activity(id: string, page = 1, pageSize = 50): Observable<PagedResult<ActivityItem>> {
    return this.http.get<PagedResult<ActivityItem>>(this.url(`/${id}/activity`), { params: { page, pageSize } });
  }
  printLog(id: string, version: number | null): Observable<void> { return this.http.post<void>(this.url(`/${id}/print-log`), { version }); }
  archive(id: string, reason: string | null, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/archive`), { reason, version }); }
  unarchive(id: string, reason: string | null, version: number): Observable<ReportVersionResponse> { return this.http.post<ReportVersionResponse>(this.url(`/${id}/unarchive`), { reason, version }); }
  deletePreview(id: string): Observable<ReportDeletePreview> { return this.http.get<ReportDeletePreview>(this.url(`/${id}/delete-preview`)); }
  delete(id: string, reason: string, confirmReference: string, password: string, kpiHistory: 'keep' | 'remove' = 'keep'): Observable<void> {
    return this.http.post<void>(this.url(`/${id}/delete`), { reason, confirmReference, password, kpiHistory });
  }
  forWorkItem(workItemId: string): Observable<ReportListItem[]> { return this.http.get<ReportListItem[]>(`${this.base}/work-items/${workItemId}/reports`); }
  forTask(taskId: string): Observable<ReportListItem[]> { return this.http.get<ReportListItem[]>(`${this.base}/tasks/${taskId}/reports`); }
  /** People who can open reports (contributor, reader, author, distribution pickers). */
  findPeople(q: string, take = 20): Observable<PersonOption[]> {
    return this.http.get<PersonOption[]>(`${this.base}/people`, { params: { q, permission: 'reports.read', take } });
  }

  // ── sections shared with work items and tasks (comments, files); reports have no "updates" feed ──
  updates(): Observable<PagedResult<UpdateItem>> { return of({ items: [], page: 1, pageSize: 20, totalCount: 0 }); }
  postUpdate(): Observable<UpdateItem> { return throwError(() => new Error('Reports have no updates feed.')); }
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

  // ── templates and settings ──
  templates(includeInactive = true): Observable<ReportTemplateListItem[]> {
    return this.http.get<ReportTemplateListItem[]>(`${this.base}/report-templates`, { params: { includeInactive } });
  }
  template(id: string): Observable<ReportTemplateDetail> { return this.http.get<ReportTemplateDetail>(`${this.base}/report-templates/${id}`); }
  createTemplate(body: SaveTemplateRequest): Observable<ReportTemplateDetail> { return this.http.post<ReportTemplateDetail>(`${this.base}/report-templates`, body); }
  updateTemplate(id: string, body: SaveTemplateRequest): Observable<ReportTemplateDetail> { return this.http.put<ReportTemplateDetail>(`${this.base}/report-templates/${id}`, body); }
  activateTemplate(id: string, active: boolean, version: number): Observable<unknown> {
    return this.http.post(`${this.base}/report-templates/${id}/activation`, { active, version });
  }
  copyTemplate(id: string): Observable<ReportTemplateDetail> { return this.http.post<ReportTemplateDetail>(`${this.base}/report-templates/${id}/copy`, {}); }
  settings(): Observable<ReportSettings> { return this.http.get<ReportSettings>(`${this.base}/report-settings`); }
  saveSettings(body: { decisionDays: number; dueSoonDays: number; maxAttachmentsPerReport: number }): Observable<ReportSettings> {
    return this.http.put<ReportSettings>(`${this.base}/report-settings`, body);
  }
}

export function reportParams(q: ReportQuery): HttpParams {
  let p = new HttpParams().set('tab', q.tab).set('page', q.page).set('pageSize', q.pageSize);
  if (q.sort) p = p.set('sort', q.sort);
  if (q.q) p = p.set('q', q.q);
  if (q.status?.length) p = p.set('status', q.status.join(','));
  if (q.typeId) p = p.set('typeId', q.typeId);
  if (q.includeArchived) p = p.set('includeArchived', true);
  return p;
}
