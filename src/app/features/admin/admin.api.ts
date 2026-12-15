import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../core/http/api-base-url';
import {
  CreateRoleRequest, CreateUserRequest, CreateUserResponse, EffectivePermissions, OverrideRequest, PagedResult,
  PermissionGroup, PermissionMatrix, PermissionOverride, RoleDetail, RoleListItem, UpdateRoleRequest, UserDetail,
  UserFields, UserListItem, UserListQuery, UserRoleItem, UserRoleChange, JobTitleListItem, JobTitleDetail, CreateJobTitleRequest,
  JobTitleFields, JobTitleSyncResult, UserReference,
} from './admin.models';

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  // Users (05-api §2)
  users(q: UserListQuery): Observable<PagedResult<UserListItem>> {
    let params = new HttpParams().set('page', q.page).set('pageSize', q.pageSize);
    if (q.search) params = params.set('search', q.search);
    if (q.roleId) params = params.set('roleId', q.roleId);
    if (q.isActive !== undefined) params = params.set('isActive', q.isActive);
    if (q.sort) params = params.set('sort', q.sort);
    if (q.jobTitleId) params = params.set('jobTitleId', q.jobTitleId);
    if (q.isAvailable !== undefined) params = params.set('isAvailable', q.isAvailable);
    return this.http.get<PagedResult<UserListItem>>(`${this.base}/users`, { params });
  }
  user(id: string): Observable<UserDetail> { return this.http.get<UserDetail>(`${this.base}/users/${id}`); }
  createUser(body: CreateUserRequest): Observable<CreateUserResponse> { return this.http.post<CreateUserResponse>(`${this.base}/users`, body); }
  updateUser(id: string, body: UserFields): Observable<void> { return this.http.put<void>(`${this.base}/users/${id}`, body); }
  setActive(id: string, active: boolean): Observable<void> { return this.http.post<void>(`${this.base}/users/${id}/${active ? 'activate' : 'deactivate'}`, null); }
  unlock(id: string): Observable<void> { return this.http.post<void>(`${this.base}/users/${id}/unlock`, null); }
  resetPassword(id: string): Observable<{ temporaryPassword: string | null }> {
    return this.http.post<{ temporaryPassword: string | null }>(`${this.base}/users/${id}/reset-password`, { newPassword: null });
  }
  userRoles(id: string): Observable<UserRoleItem[]> { return this.http.get<UserRoleItem[]>(`${this.base}/users/${id}/roles`); }
  jobTitlePreview(id: string, jobTitleId: string): Observable<UserRoleChange> {
    return this.http.get<UserRoleChange>(`${this.base}/users/${id}/job-title-preview`, { params: { jobTitleId } });
  }
  setUserRoles(id: string, roleIds: string[]): Observable<void> { return this.http.put<void>(`${this.base}/users/${id}/roles`, { roleIds }); }
  effective(id: string): Observable<EffectivePermissions> { return this.http.get<EffectivePermissions>(`${this.base}/users/${id}/permissions/effective`); }
  overrides(id: string): Observable<PermissionOverride[]> { return this.http.get<PermissionOverride[]>(`${this.base}/users/${id}/permissions/overrides`); }
  addOverride(id: string, body: OverrideRequest): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.base}/users/${id}/permissions/overrides`, body);
  }
  revokeOverride(id: string, overrideId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/users/${id}/permissions/overrides/${overrideId}`);
  }

  // Roles (05-api §3)
  roles(): Observable<RoleListItem[]> { return this.http.get<RoleListItem[]>(`${this.base}/roles`); }
  role(id: string): Observable<RoleDetail> { return this.http.get<RoleDetail>(`${this.base}/roles/${id}`); }
  createRole(body: CreateRoleRequest): Observable<{ id: string }> { return this.http.post<{ id: string }>(`${this.base}/roles`, body); }
  updateRole(id: string, body: UpdateRoleRequest): Observable<void> { return this.http.put<void>(`${this.base}/roles/${id}`, body); }
  deleteRole(id: string): Observable<void> { return this.http.delete<void>(`${this.base}/roles/${id}`); }

  // Job titles (feature 03)
  jobTitles(includeInactive = false): Observable<JobTitleListItem[]> {
    return this.http.get<JobTitleListItem[]>(`${this.base}/job-titles`, { params: { includeInactive } });
  }
  jobTitle(id: string): Observable<JobTitleDetail> { return this.http.get<JobTitleDetail>(`${this.base}/job-titles/${id}`); }
  createJobTitle(body: CreateJobTitleRequest): Observable<{ id: string }> { return this.http.post<{ id: string }>(`${this.base}/job-titles`, body); }
  updateJobTitle(id: string, body: JobTitleFields): Observable<void> { return this.http.put<void>(`${this.base}/job-titles/${id}`, body); }
  setJobTitleActive(id: string, active: boolean): Observable<void> {
    return this.http.post<void>(`${this.base}/job-titles/${id}/${active ? 'activate' : 'deactivate'}`, null);
  }
  previewJobTitleRoles(id: string, roleIds: string[]): Observable<JobTitleSyncResult> {
    return this.http.post<JobTitleSyncResult>(`${this.base}/job-titles/${id}/roles/preview`, { roleIds });
  }
  setJobTitleRoles(id: string, roleIds: string[]): Observable<JobTitleSyncResult> {
    return this.http.put<JobTitleSyncResult>(`${this.base}/job-titles/${id}/roles`, { roleIds });
  }
  reorderJobTitles(ids: string[]): Observable<void> { return this.http.put<void>(`${this.base}/job-titles/order`, { ids }); }
  jobTitleHolders(id: string): Observable<UserReference[]> { return this.http.get<UserReference[]>(`${this.base}/job-titles/${id}/holders`); }

  // Permissions (05-api §4)
  catalog(): Observable<PermissionGroup[]> { return this.http.get<PermissionGroup[]>(`${this.base}/permissions`); }
  matrix(): Observable<PermissionMatrix> { return this.http.get<PermissionMatrix>(`${this.base}/permissions/matrix`); }
  setCell(roleId: string, permission: string, granted: boolean): Observable<void> {
    return this.http.patch<void>(`${this.base}/permissions/matrix`, { roleId, permission, granted });
  }
}
