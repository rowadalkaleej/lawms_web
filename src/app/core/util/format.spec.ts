import { formatDuration, formatRelative } from './format';

describe('format', () => {
  it('writes durations in the largest whole unit', () => {
    expect(formatDuration(45, 'en')).toBe('45 minutes');
    expect(formatDuration(300, 'en')).toBe('5 hours');
    expect(formatDuration(2 * 1440 + 30, 'en')).toBe('2 days');
  });

  it('writes recent times relative to now', () => {
    const now = Date.parse('2026-12-15T10:00:00Z');
    expect(formatRelative('2026-12-15T09:55:00Z', 'en', now)).toBe('5 minutes ago');
    expect(formatRelative('2026-12-15T09:59:40Z', 'en', now)).toBe('now');
    expect(formatRelative('2026-12-14T10:00:00Z', 'en', now)).toBe('yesterday');
  });
});
