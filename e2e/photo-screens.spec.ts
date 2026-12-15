/**
 * Screenshots of the profile picture screens (feature 02 revision 1) for review; skipped unless E2E_SCREENS
 * names an output folder. Run alone: E2E_SCREENS=/tmp/screens npx playwright test e2e/photo-screens.spec.ts
 */
import { expect, test } from '@playwright/test';
import { GRADIENT_PNG } from './png';
import { PASSWORD, USERS } from './seed';

const out = process.env['E2E_SCREENS'];
const runs = [
  { lang: 'ar', device: 'desktop', email: USERS.photoF.email, viewport: { width: 1440, height: 900 }, mobile: false },
  { lang: 'en', device: 'desktop', email: USERS.photoM.email, viewport: { width: 1440, height: 900 }, mobile: false },
  { lang: 'ar', device: 'phone', email: USERS.titled.email, viewport: { width: 390, height: 844 }, mobile: true },
  { lang: 'en', device: 'phone', email: USERS.away.email, viewport: { width: 390, height: 844 }, mobile: true },
] as const;

test.skip(!out, 'set E2E_SCREENS to take screenshots');

for (const run of runs) {
  test(`photo screens ${run.lang} ${run.device}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: run.viewport, isMobile: run.mobile, hasTouch: run.mobile, deviceScaleFactor: 2 });
    await context.grantPermissions(['camera']);
    const page = await context.newPage();
    await page.addInitScript((lang) => localStorage.setItem('lawms.lang', lang), run.lang);
    await page.goto('/auth/login');
    await page.locator('input[formcontrolname="email"]').fill(run.email);
    await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/overview/);
    const shot = async (name: string) => {
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${run.lang}-${run.device}-${name}.png` });
    };

    await page.goto('/profile');
    await page.getByTestId('photo-button').click();
    await expect(page.getByTestId('photo-take')).toBeVisible();
    await shot('01-photo-menu');
    await page.keyboard.press('Escape');

    if (!run.mobile) {
      await page.getByTestId('photo-button').click();
      await page.getByTestId('photo-take').click();
      await expect(page.getByTestId('camera-capture')).toBeEnabled({ timeout: 10_000 });
      await shot('02-camera');
      await page.getByTestId('camera-capture').click();
      await shot('03-camera-captured');
      await page.locator('mat-dialog-container button[mat-dialog-close]').click();
    }

    await page.getByTestId('photo-input').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: GRADIENT_PNG(900, 700) });
    const stage = page.getByTestId('photo-stage');
    await expect(stage).toBeVisible();
    await stage.focus();
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    await shot('04-adjust');
    await page.getByTestId('photo-save').click();
    await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'photo');
    await page.waitForTimeout(3500);   // let the snack bar close
    await shot('05-saved');

    await page.getByTestId('photo-button').click();
    await page.getByTestId('photo-remove').click();
    await page.locator('mat-dialog-container button.danger').click();
    await expect(page.getByTestId('profile-avatar')).toHaveAttribute('data-avatar', 'default');
    await context.close();
  });
}
