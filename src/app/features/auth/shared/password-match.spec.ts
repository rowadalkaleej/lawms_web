import { matchState } from './password-match';

describe('matchState', () => {
  it.each([
    ['Rowad#Legal2026', '', 'empty'],
    ['', '', 'empty'],
    ['Rowad#Legal2026', 'Rowad', 'typing'],
    ['Rowad#Legal2026', 'Rowad#Legal2026', 'match'],
    ['Rowad#Legal2026', 'rowad', 'mismatch'],
    ['Rowad#Legal2026', 'Rowad#Legal2027', 'mismatch'],
    ['Rowad#Legal2026', 'Rowad#Legal20266', 'mismatch'],
    ['Rowad#Legal2026', 'Rowad #', 'mismatch'],
    ['', 'abc', 'mismatch'],
  ])('%s vs %s is %s', (password, confirm, expected) => {
    expect(matchState(password, confirm)).toBe(expected);
  });
});
