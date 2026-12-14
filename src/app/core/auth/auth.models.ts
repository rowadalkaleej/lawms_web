export interface RoleSummary {
  id: string;
  name: string;
  nameEn: string;
  nameAr: string;
}

export interface Me {
  id: string;
  email: string;
  firstNameEn: string;
  lastNameEn: string;
  firstNameAr: string;
  lastNameAr: string;
  jobTitleEn: string | null;
  jobTitleAr: string | null;
  preferredLanguage: string;
  /** Not returned by GET /api/auth/me yet (see PR notes); optional until the API adds it. */
  phoneNumber?: string | null;
  roles: RoleSummary[];
  permissions: string[];
  mustChangePassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  accessTokenExpiresAt: string;
  sessionExpiresAt: string;
  mustChangePassword: boolean;
  user: Me;
}

export interface SessionItem {
  familyId: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  isCurrent: boolean;
}

export interface UpdateMyProfileRequest {
  firstNameEn: string;
  lastNameEn: string;
  firstNameAr: string;
  lastNameAr: string;
  preferredLanguage: string;
  phoneNumber: string | null;
}
