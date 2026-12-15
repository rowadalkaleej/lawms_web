import { checkPassword, passwordOk, strength } from './password-policy';

describe('password policy', () => {
  it('accepts a password that meets every rule of the API policy', () => {
    expect(passwordOk('Rowad#Legal2026')).toBe(true);
  });
  it.each(['Short#1a', 'alllowercase#12', 'ALLUPPERCASE#12', 'NoDigitsHere#x', 'NoSymbols12345a'])('rejects %s', (value) => {
    expect(passwordOk(value)).toBe(false);
  });
  it('flags a new password equal to the current one', () => {
    const checks = checkPassword('Rowad#Legal2026', 'Rowad#Legal2026');
    expect(checks.some((c) => !c.ok)).toBe(true);
  });
  it.each([
    ['', 0],
    ['abc', 1],
    ['abcdefghijk', 1],
    ['Abcdefghijk', 1],
    ['Abcdefghij1', 2],
    ['Rowad#Legal26', 3],
    ['Rowad#Legal2026', 4],
  ])('scores %s as %i', (value, level) => {
    expect(strength(value as string)).toBe(level);
  });
});
