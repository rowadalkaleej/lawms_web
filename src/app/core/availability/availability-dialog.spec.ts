import { localDate, returnDateError } from './availability-dialog.component';

describe('availability return date', () => {
  const now = new Date(2026, 11, 31, 23, 50);

  it('formats local days across month and year ends', () => {
    expect(localDate(0, now)).toBe('2026-12-31');
    expect(localDate(1, now)).toBe('2027-01-01');
  });

  it('is optional, after today and at most a year ahead', () => {
    expect(returnDateError('', now)).toBeNull();
    expect(returnDateError('2026-12-31', now)).toBe('past');
    expect(returnDateError('2027-01-01', now)).toBeNull();
    expect(returnDateError('2027-12-31', now)).toBeNull();
    expect(returnDateError('2028-01-01', now)).toBe('tooFar');
  });
});
