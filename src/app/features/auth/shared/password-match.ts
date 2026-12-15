/** Live state of "Confirm password" against "New password" (SF-01 §6). Pure, never sent anywhere. */
export type MatchState = 'empty' | 'typing' | 'mismatch' | 'match';

export function matchState(password: string, confirm: string): MatchState {
  if (!confirm) return 'empty';
  if (password && confirm === password) return 'match';
  // M3: a correct prefix is not an error yet, the person is still typing.
  if (confirm.length < password.length && password.startsWith(confirm)) return 'typing';
  return 'mismatch';
}
