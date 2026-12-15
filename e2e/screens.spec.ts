/**
 * Screenshots of the feature 03 screens (AR + EN, desktop + phone) for review; skipped unless E2E_SCREENS
 * names an output folder. Run alone: E2E_SCREENS=/tmp/screens npx playwright test e2e/screens.spec.ts
 */
import { Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

const out = process.env['E2E_SCREENS'];
const runs = [
  { lang: 'ar', device: 'desktop', email: USERS.configAdmin.email, viewport: { width: 1440, height: 900 }, mobile: false },
  { lang: 'en', device: 'desktop', email: USERS.titleAdmin.email, viewport: { width: 1440, height: 900 }, mobile: false },
  { lang: 'ar', device: 'phone', email: USERS.manager.email, viewport: { width: 390, height: 844 }, mobile: true },
  { lang: 'en', device: 'phone', email: USERS.admin.email, viewport: { width: 390, height: 844 }, mobile: true },
] as const;

test.skip(!out, 'set E2E_SCREENS to take screenshots');

test.beforeAll(async ({ browser }) => {
  const emails = runs.map((r) => `'${r.email}'`).join(',');
  const sql = `
    INSERT INTO lawms.audit_supervisions (supervisor_user_id, employee_user_id, created_by_id, created_at_utc)
      SELECT s.id, e.id, s.id, now() FROM lawms.users s, lawms.users e
      WHERE s.email IN (${emails}) AND e.email IN ('${USERS.supervised.email}', '${USERS.away.email}') ON CONFLICT DO NOTHING;
    INSERT INTO lawms.user_availability (user_id, available_from, updated_by_id, created_at_utc)
      SELECT id, current_date + 5, id, now() FROM lawms.users WHERE email = '${USERS.away.email}' ON CONFLICT DO NOTHING;`;
  execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-v', 'ON_ERROR_STOP=1', '-q'], { input: sql });
  // Some activity of the supervised employee for the supervised activity screen.
  const page = await browser.newPage();
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(USERS.supervised.email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await page.close();
});

for (const run of runs) {
  test(`screens ${run.lang} ${run.device}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: run.viewport, isMobile: run.mobile, hasTouch: run.mobile, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.addInitScript((lang) => localStorage.setItem('lawms.lang', lang), run.lang);
    await page.goto('/auth/login');
    await page.locator('input[formcontrolname="email"]').fill(run.email);
    await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/overview/);
    const shot = async (name: string) => {
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${run.lang}-${run.device}-${name}.png`, fullPage: !run.mobile });
    };
    const go = async (url: string, ready: string) => {
      await page.goto(url);
      await expect(page.locator(ready).first()).toBeVisible();
    };

    await go('/admin/job-titles', '[data-testid="job-title-row"]');
    await shot('01-job-titles');
    await page.locator('[data-testid="job-title-row"] a.nm').first().click();
    await expect(page.getByTestId('jt-heading')).toBeVisible();
    await shot('02-job-title-panel');
    await page.getByTestId('jt-edit-roles').click();
    await page.locator('.role-list mat-checkbox input').nth(1).click();
    await page.getByTestId('jt-preview').click();
    await expect(page.getByTestId('role-preview')).toBeVisible();
    await shot('03-job-title-roles-preview');

    await go('/admin/users', '[data-testid="user-row"]');
    await shot('04-users-list');
    await page.getByTestId('user-search').fill(USERS.away.email);
    await expect(page.getByTestId('user-row')).toHaveCount(1);
    await page.getByTestId('user-row').locator('a.who').click();
    await expect(page.getByTestId('availability-chip').first()).toBeVisible();
    await shot('05-user-detail-availability');
    await page.locator('lawms-user-detail button').filter({ has: page.locator('lawms-icon[name="edit"]') }).first().click();
    await page.getByTestId('job-title-select').click();
    await page.locator('mat-option').nth(2).click();
    await expect(page.getByTestId('title-gives')).toBeVisible();
    await page.waitForTimeout(800);
    await shot('06-user-form-job-title');
    await page.keyboard.press('Escape');

    await go('/admin/configuration', '[data-testid="lv-row"]');
    await shot('07-configuration');
    await go('/admin/audit', '[data-testid="audit-row"]');
    await shot('08-audit-log');
    await page.getByTestId('audit-row').first().click();
    await expect(page.locator('lawms-audit-detail h1')).toBeVisible();
    await shot('09-audit-detail');
    await go('/admin/audit/settings', '[data-testid="event-toggle"]');
    await shot('10-audit-settings-events');
    for (const [i, name] of [[1, '11-audit-settings-alerts'], [2, '12-audit-settings-retention'], [3, '13-audit-settings-supervisors']] as const) {
      await page.getByRole('tab').nth(i).click();
      await shot(name);
    }
    await go('/audit/supervised', '[data-testid="audit-row"]');
    await shot('14-supervised-activity');
    await go('/profile', '[data-testid="availability-card"]');
    await shot('15-profile-availability-activity');
    await page.getByTestId('profile-availability').click();
    await page.getByTestId('availability-off').click();
    await shot('16-availability-dialog');
    await context.close();
  });
}
