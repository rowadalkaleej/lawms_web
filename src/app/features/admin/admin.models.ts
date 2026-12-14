import { RoleSummary } from '../../core/auth/auth.models';

export interface PagedResult<T> { items: T[]; page: number; pageSize: number; totalCount: number; }

export interface UserListItem {
  id: string; email: string; fullNameEn: string; fullNameAr: string; jobTitleEn: string | null; jobTitleAr: string | null;
  roles: RoleSummary[]; isActive: boolean; isLockedOut: boolean; lastLoginAt: string | null;
  gender?: string | null; photoVersion?: string | null;
}

export interface UserDetail extends UserListItem {
  firstNameEn: string; lastNameEn: string; firstNameAr: string; lastNameAr: string; phoneNumber: string | null;
  preferredLanguage: string; mustChangePassword: boolean; createdAt: string; lockoutEnd: string | null;
}

export interface UserListQuery { page: number; pageSize: number; search?: string; roleId?: string; isActive?: boolean; sort?: string; }

export interface UserFields {
  firstNameEn: string; lastNameEn: string; firstNameAr: string; lastNameAr: string;
  jobTitleEn: string | null; jobTitleAr: string | null; phoneNumber: string | null; preferredLanguage: string;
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

export interface PermissionItem { key: string; nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; }
export interface PermissionGroup { group: string; nameEn: string; nameAr: string; permissions: PermissionItem[]; }
export interface PermissionMatrix { roles: RoleSummary[]; groups: PermissionGroup[]; grants: Record<string, string[]>; }

export interface PermissionSource { permission: string; via: string[]; }
export interface EffectivePermissions { permissions: string[]; sources: PermissionSource[]; }
export interface UserReference { id: string; fullNameEn: string; fullNameAr: string; }
export interface PermissionOverride {
  id: string; permission: string; isGranted: boolean; reason: string | null; grantedBy: UserReference; expiresAt: string | null; createdAt: string;
}
export interface OverrideRequest { permission: string; isGranted: boolean; reason: string; expiresAt: string | null; }
