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
  phoneNumber: string | null;
  roles: RoleSummary[];
  permissions: string[];
  mustChangePassword: boolean;
  /** 'male' | 'female', set by an administrator; null for older accounts (feature 02). */
  gender?: string | null;
  /** Changes on every upload; null when the user has no picture. */
  photoVersion?: string | null;
  /** Feature 03: the job title, today's availability and how many people this user audits as a supervisor. */
  jobTitleId?: string | null;
  isAvailable?: boolean;
  availableFrom?: string | null;
  supervisesCount?: number;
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
