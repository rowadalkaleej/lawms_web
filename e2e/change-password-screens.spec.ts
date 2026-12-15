/**
 * SF-01 screenshots of the forced change password screen (AR + EN; desktop, phone, foldable) in the three
 * match states. Skipped unless E2E_SCREENS names an output folder:
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/change-password-screens.spec.ts
 */
import { Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

const out = process.env['E2E_SCREENS'];
const runs = [
  { lang: 'ar', device: 'desktop', email: USERS.viewer.email, viewport: { width: 1440, height: 1000 } },
  { lang: 'en', device: 'desktop', email: USERS.manager.email, viewport: { width: 1440, height: 1000 } },
  { lang: 'ar', device: 'phone', email: USERS.admin.email, viewport: { width: 390, height: 844 } },
  { lang: 'en', device: 'phone', email: USERS.configAdmin.email, viewport: { width: 390, height: 844 } },
  { lang: 'ar', device: 'fold', email: USERS.titleAdmin.email, viewport: { width: 884, height: 1104 } },
] as const;

test.skip(!out, 'set E2E_SCREENS to take screenshots');

function sql(statement: string): void {
  execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-v', 'ON_ERROR_STOP=1', '-q'], { input: statement });
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
}

for (const run of runs) {
  test(`change password screens ${run.lang} ${run.device}`, async ({ browser }) => {
    test.setTimeout(90_000);
    sql(`UPDATE lawms.users SET must_change_password = true, preferred_language = '${run.lang}' WHERE email = '${run.email}';`);
    const context = await browser.newContext({ viewport: run.viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    try {
      await page.goto('/auth/login');
      await page.locator('input[formcontrolname="email"]').fill(run.email);
      await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
      await page.locator('button[type="submit"]').click();
      await expect(page).toHaveURL(/\/auth\/change-password/);
      const prefix = `${run.lang}-${run.device}`;
      await shot(page, `${prefix}-0-empty`);
      await page.locator('input[formcontrolname="current"]').fill(PASSWORD);
      await page.locator('input[formcontrolname="password"]').fill('Rowad#Legal26');
      await page.locator('input[formcontrolname="confirm"]').fill('Rowad#Le');
      await expect(page.getByTestId('password-match')).toHaveAttribute('data-state', 'typing');
      await shot(page, `${prefix}-1-typing`);
      await page.locator('input[formcontrolname="confirm"]').fill('Rowad#Legal27');
      await expect(page.getByTestId('password-match')).toHaveAttribute('data-state', 'mismatch');
      await shot(page, `${prefix}-2-mismatch`);
      await page.locator('input[formcontrolname="confirm"]').fill('Rowad#Legal26');
      await expect(page.getByTestId('password-match')).toHaveAttribute('data-state', 'match');
      await shot(page, `${prefix}-3-match`);
    } finally {
      await context.close();
      sql(`UPDATE lawms.users SET must_change_password = false, preferred_language = 'ar' WHERE email = '${run.email}';`);
    }
  });
}
