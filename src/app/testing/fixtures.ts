import { Me } from '../core/auth/auth.models';

/** Test-only user fixture. */
export function makeUser(permissions: string[] = [], patch: Partial<Me> = {}): Me {
  return {
    id: 'u1', email: 'a@rais.test', firstNameEn: 'Test', lastNameEn: 'User', firstNameAr: 'مستخدم', lastNameAr: 'تجريبي',
    jobTitleEn: null, jobTitleAr: null, phoneNumber: null, preferredLanguage: 'ar', roles: [], permissions, mustChangePassword: false, ...patch,
  };
}
