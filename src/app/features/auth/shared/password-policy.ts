/** Mirrors the API's Identity password options (10 chars, upper, lower, digit, symbol). The API stays the judge. */
export interface PolicyCheck { key: string; ok: boolean; }

export function checkPassword(value: string, current = ''): PolicyCheck[] {
  const checks: PolicyCheck[] = [
    { key: 'auth.policy.length', ok: value.length >= 10 },
    { key: 'auth.policy.case', ok: /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { key: 'auth.policy.digit', ok: /\d/.test(value) },
    { key: 'auth.policy.symbol', ok: /[^A-Za-z0-9]/.test(value) },
  ];
  if (current) checks.push({ key: 'auth.policy.different', ok: value.length > 0 && value !== current });
  return checks;
}

/**
 * 1 weak, 2 medium (some rules missing), 3 good (every rule met), 4 strong (every rule met and 14+ characters).
 * SF-01 Q2: meeting every rule is never shown as "medium".
 */
export function strength(value: string): 0 | 1 | 2 | 3 | 4 {
  if (!value) return 0;
  const checks = checkPassword(value);
  const passed = checks.filter((c) => c.ok).length;
  if (passed === checks.length) return value.length >= 14 ? 4 : 3;
  return passed <= 2 ? 1 : 2;
}

export function passwordOk(value: string, current = ''): boolean {
  return checkPassword(value, current).every((c) => c.ok);
}
