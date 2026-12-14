import { safeReturnUrl } from './login.component';

describe('safeReturnUrl', () => {
  it('keeps same-app paths', () => {
    expect(safeReturnUrl('/admin/users?page=2')).toBe('/admin/users?page=2');
  });
  it.each([null, '', 'https://evil.test', '//evil.test', '/\\evil.test', '/auth/login', 'admin'])('rejects %s', (value) => {
    expect(safeReturnUrl(value)).toBe('/overview');
  });
});
