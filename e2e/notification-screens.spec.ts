/**
 * Screenshots of the feature 04 screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone: E2E_SCREENS=/tmp/screens npx playwright test e2e/notification-screens.spec.ts
 */
import { Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

const out = process.env['E2E_SCREENS'];
test.skip(!out, 'set E2E_SCREENS to take screenshots');

const sql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-v', 'ON_ERROR_STOP=1', '-q'], { input: query });

const SAMPLES = {
  ar: [
    ['access.roles_changed', 'access', 'تغيّرت أدوارك', 'أضاف اختبار الإشعارات دور «مستشار» إلى حسابك.', '/profile', 10, true],
    ['account.new_sign_in', 'account_security', 'تسجيل دخول جديد إلى حسابك', 'تم الدخول من Chrome على Windows. إذا لم يكن أنت فغيّر كلمة المرور.', '/profile', 60, false],
    ['availability.changed_by_other', 'availability', 'تغيّرت حالة توفرك', 'حدّدك اختبار الإشعارات غير متاح حتى ٢٠ ديسمبر.', '/profile', 300, true],
    ['audit.alert', 'audit', 'تنبيه تدقيق: تغيير أدوار مسمى وظيفي', 'النتيجة: نجاح · السجل: مسمى وظيفي', '/overview', 1500, true],
  ],
  en: [
    ['access.roles_changed', 'access', 'Your roles changed', 'Test Notify added the "Counsel" role to your account.', '/profile', 10, true],
    ['account.new_sign_in', 'account_security', 'New sign-in to your account', 'Signed in from Chrome on Windows. If this was not you, change your password.', '/profile', 60, false],
    ['availability.changed_by_other', 'availability', 'Your availability was changed', 'Test Notify marked you not available until 20 December.', '/profile', 300, true],
    ['audit.alert', 'audit', 'Audit alert: job title roles changed', 'Outcome: success · Record: job title', '/overview', 1500, true],
  ],
} as const;

const runs = [
  { lang: 'ar', email: USERS.notified.email },
  { lang: 'en', email: USERS.notified2.email },
] as const;

test.beforeAll(() => {
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  let s = `UPDATE lawms.users SET preferred_language = 'en' WHERE email = ${q(USERS.notified2.email)};\n`;
  for (const run of runs) {
    for (const [type, cat, title, body, link, minutes, actor] of SAMPLES[run.lang]) {
      s += `INSERT INTO lawms.notifications (id, recipient_user_id, type, category, title, body, link, actor_user_id, created_at_utc)
        SELECT gen_random_uuid(), u.id, ${q(type)}, ${q(cat)}, ${q(title)}, ${q(body)}, ${q(link)}, ${actor ? `(SELECT id FROM lawms.users WHERE email = ${q(USERS.notifAdmin.email)})` : 'NULL'},
        now() - interval '${minutes} minutes' FROM lawms.users u WHERE u.email = ${q(run.email)};\n`;
    }
  }
  s += `INSERT INTO lawms.pending_actions (id, kind, subject_id, reference, title_en, title_ar, link, assignee_user_id, assigned_by_user_id, priority, opened_at_utc, reminder_count, escalation_level, due_date)
    SELECT gen_random_uuid(), 'e2e', 'TSK-118', 'TSK-118', 'Review the supply contract', 'مراجعة عقد التوريد', '/profile', u.id, (SELECT id FROM lawms.users WHERE email = ${q(USERS.notifAdmin.email)}), 'urgent', now() - interval '30 hours', 2, 1, current_date
    FROM lawms.users u WHERE u.email = ${q(USERS.notified2.email)} ON CONFLICT DO NOTHING;
    INSERT INTO lawms.pending_actions (id, kind, subject_id, reference, title_en, title_ar, link, assignee_user_id, priority, opened_at_utc, reminder_count, escalation_level)
    SELECT gen_random_uuid(), 'e2e', 'WI-2026-041', 'WI-2026-041', 'Reply to the ministry letter', 'الرد على مراسلة الوزارة', '/overview', u.id, 'high', now() - interval '20 hours', 0, 0
    FROM lawms.users u WHERE u.email = ${q(USERS.notified2.email)} ON CONFLICT DO NOTHING;`;
  sql(s);
});

async function open(page: Page, lang: string, email: string): Promise<void> {
  await page.addInitScript((l) => localStorage.setItem('lawms.lang', l), lang);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await page.goto('/overview');
}

for (const run of runs) {
  test(`notification screens ${run.lang}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const shot = async (page: Page, name: string) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${out}/${run.lang}-${name}.png` });
    };

    // Desktop: bell menu (A), page (A), my settings (A).
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await desktop.newPage();
    await open(page, run.lang, run.email);
    await page.getByTestId('bell').click();
    await expect(page.getByTestId('bell-menu')).toBeVisible();
    await shot(page, 'desktop-1-bell');
    await page.keyboard.press('Escape');
    await page.goto('/notifications?tab=all');
    await expect(page.getByTestId('notification').first()).toBeVisible();
    await shot(page, 'desktop-2-page-all');
    await page.goto('/notifications?tab=actions');
    await shot(page, 'desktop-3-page-actions');
    await page.goto('/notifications/preferences');
    await expect(page.getByTestId('pref-toggle').first()).toBeVisible();
    await shot(page, 'desktop-4-preferences');
    await desktop.close();

    // Admin: defaults (B), action required + working time (A), email log.
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const admin = await adminCtx.newPage();
    await open(admin, run.lang, USERS.notifAdmin.email);
    await admin.goto('/admin/notifications?type=access.roles_changed');
    await expect(admin.getByTestId('type-row').first()).toBeVisible();
    await shot(admin, 'desktop-5-admin-defaults');
    await admin.goto('/admin/notifications?tab=actions');
    await expect(admin.getByTestId('working-time')).toBeVisible();
    await shot(admin, 'desktop-6-admin-actions');
    await admin.getByTestId('working-time').scrollIntoViewIfNeeded();
    await shot(admin, 'desktop-7-admin-working-time');
    await admin.goto('/admin/notifications?tab=deliveries');
    await shot(admin, 'desktop-8-admin-email-log');
    await adminCtx.close();

    // Foldable (B): list and details side by side.
    const fold = await browser.newContext({ viewport: { width: 884, height: 1104 }, deviceScaleFactor: 2 });
    const f = await fold.newPage();
    await open(f, run.lang, run.email);
    await f.goto('/notifications?tab=actions');
    await f.getByTestId('action-item').first().click();
    await shot(f, 'fold-1-actions');
    await f.goto('/notifications?tab=all');
    await f.getByTestId('notification').first().click();
    await shot(f, 'fold-2-notification');
    await fold.close();

    // Phone (C): the bell opens the page with action cards first.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const p = await phone.newPage();
    await open(p, run.lang, run.email);
    await p.getByTestId('bell').click();
    await expect(p).toHaveURL(/\/notifications/);
    await shot(p, 'phone-1-actions');
    await p.getByTestId('tab-all').click();
    await shot(p, 'phone-2-all');
    await p.goto('/notifications/preferences');
    await shot(p, 'phone-3-preferences');
    await phone.close();
  });
}
