import { Browser, BrowserContext, Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  // Sign-in switches to the account's language (Arabic for the test users); a new page load goes back to English.
  await page.goto('/overview');
}

async function context(browser: Browser, viewport?: { width: number; height: number }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'en-GB', ...(viewport ? { viewport } : {}) });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  return ctx;
}

async function asUser(browser: Browser, email: string, viewport?: { width: number; height: number }): Promise<Page> {
  const page = await (await context(browser, viewport)).newPage();
  await signIn(page, email);
  return page;
}

/** Rows written by the API, read straight from the test database. */
function sql(query: string): string {
  return execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-c', query], { encoding: 'utf8' }).trim();
}

test.describe('notifications', () => {
  test('the bell shows waiting actions and live notifications; a click opens the item; tabs stay in sync', async ({ browser }) => {
    const ctx = await context(browser);
    const page = await ctx.newPage();
    await signIn(page, USERS.notified.email);

    // Items waiting for action: red badge, red block in the menu, escalated banner.
    await expect(page.getByTestId('bell-badge')).toHaveText('2');
    await expect(page.getByTestId('bell-badge')).toHaveClass(/red/);
    await expect(page.getByTestId('escalated-banner')).toContainText('1 escalated');
    await page.getByTestId('bell').click();
    const menu = page.getByTestId('bell-menu');
    await expect(menu.getByTestId('action-item')).toHaveCount(2);
    await expect(menu.getByTestId('action-item').first()).toContainText('مراجعة عقد التوريد');
    await expect(menu.getByTestId('action-item').first()).toContainText('Escalated');
    // A click on an action goes to the item itself (owner's request).
    await menu.getByTestId('action-item').first().click();
    await expect(page).toHaveURL(/\/profile$/);

    // A second tab of the same session.
    const other = await ctx.newPage();
    await other.goto('/overview');
    await expect(other.getByTestId('bell')).toBeVisible();

    // Change the password: the "password changed" notification arrives live in the other tab.
    await page.goto('/auth/change-password');
    await page.locator('input[formcontrolname="current"]').fill(PASSWORD);
    await page.locator('input[formcontrolname="password"]').fill(PASSWORD + 'x');
    await page.locator('input[formcontrolname="confirm"]').fill(PASSWORD + 'x');
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/overview/);

    await other.getByTestId('bell').click();
    const row = other.getByTestId('bell-menu').locator('lawms-notification-row[data-type="account.password_changed"]');
    await expect(row).toHaveAttribute('data-read', 'false', { timeout: 15_000 });
    // The security email is always sent (mandatory) and queued for delivery.
    await expect.poll(() => sql(`SELECT count(*) FROM lawms.email_deliveries d JOIN lawms.users u ON u.id = d.recipient_user_id
      WHERE u.email = '${USERS.notified.email}' AND d.type = 'account.password_changed'`)).toBe('1');

    // Mark all as read in one tab: the other tab follows.
    await other.getByTestId('mark-all-read').click();
    await expect(row).toHaveAttribute('data-read', 'true');
    await page.getByTestId('bell').click();
    await expect(page.getByTestId('bell-menu').locator('lawms-notification-row[data-type="account.password_changed"]')).toHaveAttribute('data-read', 'true');
    await page.keyboard.press('Escape');

    // A click on the notification opens what it is about.
    await page.getByTestId('bell').click();
    await page.getByTestId('bell-menu').locator('lawms-notification-row[data-type="account.password_changed"] [data-testid=notification]').click();
    await expect(page).toHaveURL(/\/profile/);

    // Put the password back for the next run of this file.
    sql(`UPDATE lawms.users SET password_hash = (SELECT password_hash FROM lawms.users WHERE email = '${USERS.notified2.email}') WHERE email = '${USERS.notified.email}'`);
    await ctx.close();
  });

  test('a choice in my settings decides how a notification reaches me; an admin lock overrides it', async ({ browser }) => {
    const user = await asUser(browser, USERS.notified2.email);
    await user.goto('/notifications/preferences');
    const rolesEmail = user.locator('tr[data-type="access.roles_changed"] [data-channel=email]');
    await rolesEmail.getByTestId('pref-toggle').locator('button').click();
    await expect(rolesEmail.getByTestId('pref-toggle').locator('button')).toHaveAttribute('aria-checked', 'true');
    // Saved (the switch moves at once; the row is written when the API answers).
    await expect.poll(() => sql(`SELECT count(*) FROM lawms.user_notification_preferences p JOIN lawms.users u ON u.id = p.user_id
      WHERE u.email = '${USERS.notified2.email}' AND p.type = 'access.roles_changed'`)).toBe('1');
    // Security emails show "Always on" with no switch.
    await expect(user.locator('tr[data-type="account.password_changed"] [data-channel=email] [data-testid=always-on]')).toBeVisible();

    // An administrator changes this user's roles.
    const admin = await asUser(browser, USERS.notifAdmin.email);
    await admin.goto('/admin/users');
    await admin.getByTestId('user-search').fill(USERS.notified2.email);
    await admin.getByTestId('user-row').filter({ hasText: USERS.notified2.email }).locator('a.who').click();
    await admin.getByRole('tab', { name: 'Roles & permissions' }).click();
    await admin.locator('li[data-role="e2e_reports"] mat-checkbox input').check();
    await admin.getByRole('button', { name: /Save roles/ }).click();

    // In the app (live) and by email, because the user turned email on.
    await user.goto('/notifications');
    await user.getByTestId('tab-all').click();
    await expect(user.locator('lawms-notification-row[data-type="access.roles_changed"]')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => sql(`SELECT count(*) FROM lawms.email_deliveries d JOIN lawms.users u ON u.id = d.recipient_user_id
      WHERE u.email = '${USERS.notified2.email}' AND d.type = 'access.roles_changed'`)).toBe('1');

    // The administrator turns email off for everyone and locks it (design B: an expandable row).
    await admin.goto('/admin/notifications');
    const row = admin.locator('[data-type="access.roles_changed"]');
    await row.getByTestId('type-row').click();
    const email = row.locator('[data-channel=email]').last();
    await email.getByTestId('lock-toggle').locator('button').click();
    await admin.getByRole('dialog').getByRole('button', { name: /Lock/ }).click();
    await expect(email.getByTestId('lock-toggle').locator('button')).toHaveAttribute('aria-checked', 'true');

    // The user now sees the switch locked by the administrator (live: settings changed).
    await user.goto('/notifications/preferences');
    await expect(rolesEmail).toContainText('Set by your administrator');
    await expect(rolesEmail.getByTestId('pref-toggle').locator('button')).toBeDisabled();

    // Back to the default for the next run.
    await row.getByTestId('type-reset').click();
    await expect(email.getByTestId('lock-toggle').locator('button')).toHaveAttribute('aria-checked', 'false');
  });

  test('admins set reminders per priority and the working week', async ({ browser }) => {
    const admin = await asUser(browser, USERS.notifAdmin.email);
    await admin.goto('/admin/notifications?tab=actions');
    const low = admin.locator('tr[data-priority=low]');
    await low.getByTestId('policy-enabled').locator('button').click();
    await expect(low.getByTestId('policy-enabled').locator('button')).toHaveAttribute('aria-checked', 'true');
    // Urgent: remind at any time, not only during working time.
    const urgent = admin.locator('tr[data-priority=urgent]');
    await urgent.getByRole('radio', { name: 'Any time' }).click();
    await expect.poll(() => sql(`SELECT timing FROM lawms.action_reminder_policies WHERE priority = 'urgent'`)).toBe('any_time');
    // The late person shows with their item.
    await expect(admin.getByTestId('late-items')).toContainText('Review the supply contract');

    // Saturday becomes a working day 09:00 to 13:00.
    const sat = admin.locator('li[data-day="6"]');
    await sat.getByTestId('day-on').locator('button').click();
    await sat.getByTestId('day-start').fill('09:00');
    await sat.getByTestId('day-end').fill('13:00');
    await admin.getByTestId('save-week').click();
    await expect.poll(() => sql(`SELECT count(*) FROM lawms.working_time_settings`)).toBe('1');

    // A non-working date.
    await admin.getByTestId('new-day-date').fill('2027-09-23');
    await admin.getByTestId('new-day-ar').fill('اليوم الوطني');
    await admin.getByTestId('new-day-en').fill('National Day');
    await admin.getByTestId('add-day').click();
    await expect(admin.locator('li[data-date="2027-09-23"]')).toContainText('National Day');
    await admin.locator('li[data-date="2027-09-23"]').getByTestId('remove-day').click();
    await expect(admin.locator('li[data-date="2027-09-23"]')).toHaveCount(0);

    // Email log tab.
    await admin.getByRole('tab', { name: 'Email log' }).click();
    await expect(admin.locator('.tile[data-tile=queued]')).toBeVisible();
  });

  test('phone: the bell opens the page with "waiting for your action" cards first (design C)', async ({ browser }) => {
    const page = await asUser(browser, USERS.notified.email, { width: 390, height: 844 });
    await page.getByTestId('bell').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByTestId('tab-actions')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('lawms-action-list.cards [data-testid=action-item]')).toHaveCount(2);
    await page.getByTestId('action-open').first().click();
    await expect(page).toHaveURL(/\/profile$/);
  });

  test('foldable: list and details side by side (design B)', async ({ browser }) => {
    const page = await asUser(browser, USERS.notified.email, { width: 884, height: 1104 });
    await page.getByTestId('bell').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await page.getByTestId('action-item').nth(1).click();
    await expect(page.getByTestId('detail-pane')).toContainText('الرد على مراسلة الوزارة');
    await page.getByTestId('detail-open').click();
    await expect(page).toHaveURL(/\/overview$/);
  });
});
