import { pathOf, safeLink } from './notification-links';

describe('safeLink', () => {
  it('keeps in-app paths', () => {
    expect(safeLink('/admin/users/1')).toBe('/admin/users/1');
    expect(safeLink(' /profile ')).toBe('/profile');
  });

  it('drops links that could leave the app', () => {
    for (const bad of ['//evil.test/x', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', 'profile', '', null, undefined, '/a\nb']) {
      expect(safeLink(bad)).toBeNull();
    }
  });

  it('compares paths without query or fragment', () => {
    expect(pathOf('/admin/audit/5?x=1#top')).toBe('/admin/audit/5');
  });
});
