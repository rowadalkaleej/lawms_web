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

export function strength(value: string): 0 | 1 | 2 | 3 | 4 {
  if (!value) return 0;
  const passed = checkPassword(value).filter((c) => c.ok).length;
  const bonus = value.length >= 14 ? 1 : 0;
  return Math.min(4, Math.max(1, passed - 1 + bonus)) as 1 | 2 | 3 | 4;
}

export function passwordOk(value: string, current = ''): boolean {
  return checkPassword(value, current).every((c) => c.ok);
}
