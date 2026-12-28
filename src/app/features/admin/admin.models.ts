import { RoleSummary } from '../../core/auth/auth.models';

export interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number; }

export interface UserListItem {
  id: string; email: string; fullNameEn: string; fullNameAr: string; jobTitleEn: string | null; jobTitleAr: string | null;
  roles: RoleSummary[]; isActive: boolean; isLockedOut: boolean; lastLoginAt: string | null;
  gender?: string | null; photoVersion?: string | null;
  /** Feature 03. */
  jobTitleId?: string | null; isAvailable?: boolean; availableFrom?: string | null;
}

export interface UserDetail extends UserListItem {
  firstNameEn: string; lastNameEn: string; firstNameAr: string; lastNameAr: string; phoneNumber: string | null;
  preferredLanguage: string; mustChangePassword: boolean; createdAt: string; lockoutEnd: string | null;
}

export interface UserListQuery {
  page: number; pageSize: number; search?: string; roleId?: string; isActive?: boolean; sort?: string; jobTitleId?: string; isAvailable?: boolean;
}

export interface UserFields {
  firstNameEn: string; lastNameEn: string; firstNameAr: string; lastNameAr: string;
  jobTitleId: string | null; phoneNumber: string | null; preferredLanguage: string;
  gender: string;
}

export interface CreateUserRequest extends UserFields { email: string; roleIds: string[]; password: string | null; sendWelcomeEmail: boolean; }
export interface CreateUserResponse { id: string; temporaryPassword: string | null; }

export interface RoleListItem {
  id: string; name: string; nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null;
  isSystem: boolean; isActive: boolean; memberCount: number; permissionCount: number;
}
export interface RoleDetail extends RoleListItem { permissions: string[]; }
export interface CreateRoleRequest { name: string; nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; permissions: string[]; }
export interface UpdateRoleRequest { nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; isActive: boolean; }

/** `isProtected`: belongs to a system role; the matrix and the exceptions can't change it. */
export interface PermissionItem { key: string; nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; isProtected?: boolean; }
export interface PermissionGroup { group: string; nameEn: string; nameAr: string; permissions: PermissionItem[]; }
export interface PermissionMatrix { roles: RoleSummary[]; groups: PermissionGroup[]; grants: Record<string, string[]>; }

export interface PermissionSource { permission: string; via: string[]; }
export interface EffectivePermissions { permissions: string[]; sources: PermissionSource[]; }
/** A person shown in a list; gender and photo version draw the avatar. */
export interface UserReference {
  id: string; fullNameEn: string; fullNameAr: string; gender?: string | null; photoVersion?: string | null;
}
export interface PermissionOverride {
  id: string; permission: string; isGranted: boolean; reason: string | null; grantedBy: UserReference; expiresAt: string | null; createdAt: string;
}
export interface OverrideRequest { permission: string; isGranted: boolean; reason: string; expiresAt: string | null; }

/** A role of a user and where it comes from (feature 03). */
export type RoleSource = 'direct' | 'job_title';
export interface UserRoleItem extends RoleSummary { source: RoleSource; }

// Job titles (feature 03, 05-api §1)
export interface JobTitleListItem {
  id: string; code: string; nameEn: string; nameAr: string; isActive: boolean; isSystem: boolean; sortOrder: number;
  roles: RoleSummary[]; holderCount: number;
}
export interface JobTitleDetail extends JobTitleListItem { descriptionEn: string | null; descriptionAr: string | null; }
export interface JobTitleFields { nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; }
export interface CreateJobTitleRequest extends JobTitleFields { code: string | null; roleIds: string[]; }
export interface UserRoleChange { user: UserReference; added: RoleSummary[]; removed: RoleSummary[]; }
export interface JobTitleSyncResult { affected: UserRoleChange[]; wouldRemoveLastAdmin: boolean; }
