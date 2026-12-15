import { Browser, Page, expect, test } from '@playwright/test';
import { PASSWORD, USERS } from './seed';

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
}

async function asUser(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext({ locale: 'en-GB' })).newPage();
  await page.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  await signIn(page, email);
  return page;
}

async function pick(page: Page, select: string, option: string | RegExp): Promise<void> {
  await page.getByTestId(select).click();
  await page.getByRole('option', { name: option }).click();
}

async function openUser(page: Page, email: string): Promise<void> {
  await page.goto('/admin/users');
  await page.getByTestId('user-search').fill(email);
  const row = page.getByTestId('user-row').filter({ hasText: email });
  await expect(row).toHaveCount(1);
  await row.locator('a.who').click();
}

test.describe('employees, job titles, availability, configuration and audit', () => {
  test('a job title gives its roles to holders, previews changes, and cannot be deactivated while held', async ({ browser }) => {
    const name = `E2E Counsel ${Date.now()}`;
    const admin = await asUser(browser, USERS.titleAdmin.email);
    await admin.goto('/admin/job-titles');
    await admin.getByTestId('new-job-title').click();
    await admin.getByTestId('jt-name-ar').fill(`مستشار ${Date.now()}`);
    await admin.getByTestId('jt-name-en').fill(name);
    await pick(admin, 'jt-roles', 'E2E reports');
    await admin.keyboard.press('Escape');
    await admin.getByTestId('jt-save').click();
    await expect(admin.getByTestId('jt-heading')).toHaveText(name);

    // Give the title to a user: the form says what it gives and previews the change.
    await openUser(admin, USERS.titled.email);
    await admin.getByRole('button', { name: 'Edit' }).first().click();
    await pick(admin, 'job-title-select', name);
    await expect(admin.getByTestId('title-gives')).toContainText('E2E reports');
    await expect(admin.getByTestId('role-preview')).toContainText('+ E2E reports');
    await admin.getByRole('button', { name: 'Save' }).click();
    await expect(admin.getByTestId('detail-title')).toHaveText(name);
    await admin.getByRole('tab', { name: 'Roles & permissions' }).click();
    await expect(admin.locator('li[data-role="e2e_reports"]').getByTestId('from-title')).toBeVisible();

    // The holder gets the permission.
    const titled = await asUser(browser, USERS.titled.email);
    await titled.goto('/reports');
    await expect(titled).not.toHaveURL(/forbidden/);

    // A title in use cannot be deactivated; removing its role previews and updates the holder.
    await admin.goto('/admin/job-titles');
    await admin.getByTestId('job-title-row').filter({ hasText: name }).locator('a.nm').click();
    await expect(admin.getByTestId('jt-deactivate')).toBeDisabled();
    await expect(admin.getByTestId('jt-has-holders')).toBeVisible();
    await admin.getByTestId('jt-edit-roles').click();
    await admin.locator('[data-role="e2e_reports"] input').uncheck();
    await admin.getByTestId('jt-preview').click();
    await expect(admin.getByTestId('role-preview')).toContainText('Test Titled');
    await expect(admin.getByTestId('role-preview')).toContainText('− E2E reports');
    await admin.getByTestId('jt-confirm-roles').click();
    await expect(admin.getByText('1 employees updated')).toBeVisible();

    await titled.reload();
    // Same URL before and after the reload: wait for the session restore, or the next navigation cancels a rotated refresh.
    await expect(titled.getByTestId('user-menu')).toBeVisible();
    await titled.goto('/reports');
    await expect(titled).toHaveURL(/forbidden/);
  });

  test('a user marks themself not available, and the users list filters on it', async ({ browser }) => {
    const away = await asUser(browser, USERS.away.email);
    await away.getByTestId('user-menu').first().click();
    await away.getByTestId('menu-availability').click();
    await away.getByTestId('availability-off').click();
    await away.getByTestId('availability-save').click();
    await expect(away.getByTestId('away-dot').first()).toBeVisible();
    await away.goto('/profile');
    await expect(away.getByTestId('availability-card').getByTestId('availability-chip')).toHaveText(/Not available/);

    const manager = await asUser(browser, USERS.manager.email);
    await manager.goto('/admin/users');
    await pick(manager, 'availability-filter', 'Not available');
    await expect(manager.getByTestId('user-row')).toHaveCount(1);
    await expect(manager.getByTestId('user-row')).toContainText(USERS.away.email);
  });

  test('an event turned off writes no row; the log shows diffs and exports CSV', async ({ browser }) => {
    const page = await asUser(browser, USERS.configAdmin.email);
    await page.goto('/admin/audit/settings');
    const row = page.locator('li[data-event="LookupItemCreated"]');
    // The switch flips at once (optimistic): wait for the save, or the next navigation cancels it.
    const saved = page.waitForResponse((r) => r.url().includes('/api/audit/settings/events/LookupItemCreated') && r.request().method() === 'PUT');
    await row.getByRole('switch').click();
    expect((await saved).ok()).toBe(true);
    await expect(row.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    // Security events are locked on.
    await expect(page.locator('li[data-event="LoginFailed"]').getByTestId('event-always-on')).toBeVisible();

    await page.goto('/admin/configuration');
    const card = page.locator('[data-list="task_types"]');
    await card.getByTestId('lv-add').click();
    await page.getByTestId('lv-name-ar').fill(`نوع ${Date.now()}`);
    await page.getByTestId('lv-name-en').fill(`E2E type ${Date.now()}`);
    const created = page.waitForResponse((r) => r.url().includes('/api/lookups/task_types') && r.request().method() === 'POST');
    await page.getByTestId('lv-save').click();
    expect((await created).ok()).toBe(true);
    await expect(card.getByTestId('lv-row').filter({ hasText: 'E2E type' }).first()).toBeVisible();

    await page.goto('/admin/audit?action=LookupItemCreated');
    await expect(page.getByText('No entries for this filter.')).toBeVisible();

    await page.goto('/admin/audit?action=AuditSettingsChanged');
    await page.getByTestId('audit-row').first().click();
    await expect(page.getByTestId('audit-diff')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/admin/audit');
    const download = page.waitForEvent('download');
    await page.getByTestId('audit-export').click();
    expect((await download).suggestedFilename()).toMatch(/^audit-.*\.csv$/);

    await page.goto('/admin/audit/settings');
    const restored = page.waitForResponse((r) => r.url().includes('/api/audit/settings/events/LookupItemCreated') && r.request().method() === 'PUT');
    await page.locator('li[data-event="LookupItemCreated"]').getByRole('switch').click();
    expect((await restored).ok()).toBe(true);
  });

  test('a supervisor sees only the activity of the employees they audit, without sensitive fields', async ({ browser }) => {
    const admin = await asUser(browser, USERS.configAdmin.email);
    await admin.goto('/admin/audit/settings');
    await admin.getByRole('tab', { name: 'Supervisors' }).click();
    await admin.getByTestId('add-supervisor').click();
    await admin.getByTestId('supervisor-picker').fill(USERS.supervisor.email);
    await admin.getByRole('option', { name: 'Test Supervisor' }).click();
    await admin.getByTestId('employee-picker').fill(USERS.supervised.email);
    await admin.getByRole('option', { name: 'Test Supervised' }).click();
    await admin.getByTestId('supervision-save').click();
    await expect(admin.getByTestId('supervision')).toContainText('Test Supervised');
    // Every person shows their picture: default avatars follow gender (supervisor male, employee female).
    await expect(admin.getByTestId('supervision').locator('h2 lawms-avatar img')).toHaveAttribute('src', /avatars\/male\.svg/);
    await expect(admin.getByTestId('supervision').locator('.chips lawms-avatar img')).toHaveAttribute('src', /avatars\/female\.svg/);

    await asUser(browser, USERS.supervised.email);

    const sup = await asUser(browser, USERS.supervisor.email);
    await sup.goto('/audit/supervised');
    const rows = sup.getByTestId('audit-row');
    await expect(rows.first()).toBeVisible();
    const people = await rows.locator('td:nth-child(2)').allInnerTexts();
    expect(new Set(people.map((p) => p.trim()))).toEqual(new Set(['Test Supervised']));
    await expect(rows.first().locator('lawms-avatar')).toHaveAttribute('data-avatar', 'default');
    await rows.first().click();
    await expect(sup.locator('lawms-audit-detail dd.ltr').filter({ hasText: /^–$/ }).first()).toBeVisible();
  });
});
