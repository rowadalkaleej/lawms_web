import { HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AttachmentItem, AttachmentList, CommentItem, PagedResult, PersonOption, UpdateItem, UpdateKind, UploadResult,
} from '../data/work-item.models';

/**
 * What the shared updates, comments and files sections call. Work items and tasks (feature 06) both answer it,
 * with the record id as the first argument, so one set of sections serves both.
 */
export interface SectionSource {
  updates(id: string, page?: number, pageSize?: number): Observable<PagedResult<UpdateItem>>;
  postUpdate(id: string, kind: UpdateKind, body: string): Observable<UpdateItem>;
  comments(id: string, page?: number, pageSize?: number): Observable<PagedResult<CommentItem>>;
  addComment(id: string, body: string, mentionedUserIds: string[]): Observable<CommentItem>;
  editComment(id: string, commentId: string, body: string, mentionedUserIds: string[]): Observable<CommentItem>;
  deleteComment(id: string, commentId: string): Observable<void>;
  mentionable(id: string, q: string): Observable<PersonOption[]>;
  attachments(id: string, includeRemoved?: boolean): Observable<AttachmentList>;
  upload(id: string, file: File, description: string | null): Observable<HttpEvent<UploadResult>>;
  renameAttachment(id: string, attachmentId: string, name: string | null, description: string | null): Observable<AttachmentItem>;
  removeAttachment(id: string, attachmentId: string, reason: string): Observable<void>;
  restoreAttachment(id: string, attachmentId: string): Observable<AttachmentItem>;
  content(id: string, attachmentId: string, inline: boolean): Observable<Blob>;
}
