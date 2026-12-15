import { Browser, Page, expect, test } from '@playwright/test';
import { PASSWORD, USERS } from './seed';

async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
}

async function navRoutes(page: Page): Promise<string[]> {
  const inline = await page.getByTestId('nav-link').evaluateAll((els) => els.map((e) => e.getAttribute('data-route') ?? ''));
  const menus = page.getByTestId('nav-menu');
  const all = [...inline];
  for (let i = 0; i < (await menus.count()); i++) {
    await menus.nth(i).click();
    all.push(...(await page.locator('.mat-mdc-menu-panel [data-testid="nav-link"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-route') ?? ''))));
    await page.keyboard.press('Escape');
  }
  return [...new Set(all)].sort();
}

async function storageSnapshot(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const dump = (s: Storage) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`).join(';');
    const dbs = 'databases' in indexedDB ? (await indexedDB.databases()).map((d) => d.name).join(',') : '';
    return `${dump(localStorage)}|${dump(sessionStorage)}|${document.cookie}|${dbs}|${location.href}`;
  });
}

test.describe('identity & access', () => {
  test('wrong password shows an error and stays signed out', async ({ page }) => {
    await signIn(page, USERS.viewer.email, 'Wrong#Password1');
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('each role sees only its menu entries, and blocked routes go to 403', async ({ page }) => {
    await signIn(page, USERS.viewer.email);
    await expect(page).toHaveURL(/\/overview/);
    expect(await navRoutes(page)).toEqual(['/approvals', '/overview', '/performance', '/tasks', '/work-items']);
    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/forbidden/);

    await page.getByTestId('user-menu').click();
    await page.getByTestId('logout').click();
    await expect(page).toHaveURL(/\/auth\/login\?reason=signedOut/);

    await signIn(page, USERS.admin.email);
    await expect(page).toHaveURL(/\/overview/);
    const adminRoutes = await navRoutes(page);
    expect(adminRoutes).toContain('/admin/users');
    expect(adminRoutes).toContain('/admin/roles');
  });

  test('nothing auth-related is kept in web storage, cookies visible to scripts or the URL', async ({ page }) => {
    await signIn(page, USERS.admin.email);
    await expect(page).toHaveURL(/\/overview/);
    await page.goto('/admin/users');
    await expect(page.getByTestId('user-row').first()).toBeVisible();
    const snap = await storageSnapshot(page);
    expect(snap).not.toMatch(/eyJ|token|lawms_rt/i);
  });

  test('a user opens in the side panel, and the square button turns it into the full page', async ({ page }) => {
    await signIn(page, USERS.admin.email);
    await expect(page).toHaveURL(/\/overview/);
    await page.goto('/admin/users');
    await page.getByTestId('user-row').first().locator('a.who').click();
    await expect(page.getByTestId('side-panel')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await page.getByTestId('side-panel-full').click();
    await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]+$/);
    await expect(page.getByTestId('side-panel')).toHaveCount(0);
    await page.reload();
    await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]+$/);
  });

  test('a reload restores the session from the refresh cookie', async ({ page }) => {
    await signIn(page, USERS.admin.email);
    await expect(page).toHaveURL(/\/overview/);
    await page.goto('/admin/users');
    await expect(page.getByTestId('user-row').first()).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/admin\/users/);
    await expect(page.getByTestId('user-row').first()).toBeVisible();
  });

  test('two tabs reloading at once share one refresh (no reuse sign-out)', async ({ browser }) => {
    const context = await browser.newContext();
    const a = await context.newPage();
    await signIn(a, USERS.admin.email);
    await expect(a).toHaveURL(/\/overview/);
    const b = await context.newPage();
    await b.goto('/admin/roles');
    await expect(b).toHaveURL(/\/admin\/roles/);
    // The URL shows before the app finished restoring the session: wait for it, or the reload cancels that refresh.
    await expect(b.getByTestId('user-menu')).toBeVisible();
    await Promise.all([a.reload(), b.reload()]);
    await expect(a).toHaveURL(/\/overview/);
    await expect(b).toHaveURL(/\/admin\/roles/);
    // The URL is the same before and after a reload: wait until both tabs finished restoring the session,
    // or the next navigation aborts a refresh the API already rotated (the cookie never arrives → reuse).
    await expect(a.getByTestId('user-menu')).toBeVisible();
    await expect(b.getByTestId('user-menu')).toBeVisible();
    await b.goto('/profile');
    await expect(b.getByTestId('session-row').first()).toBeVisible();
    await context.close();
  });

  test('a reload that loses the refresh answer keeps the session (grace window)', async ({ page }) => {
    await signIn(page, USERS.reloader.email);
    await expect(page).toHaveURL(/\/overview/);
    await page.goto('/profile');
    await expect(page.getByTestId('session-row').first()).toBeVisible();

    // The API rotates the token, but the browser never gets the answer (as when the user reloads at that moment).
    let lost = 0;
    let dropped!: () => void;
    const answerDropped = new Promise<void>((resolve) => (dropped = resolve));
    const refreshCall = (url: URL) => url.pathname.endsWith('/api/auth/refresh-token');
    await page.route(refreshCall, async (route) => {
      if (lost++ === 0) {
        // route.fetch shares the context's cookie jar: put the old cookie back, as if the answer never arrived.
        const before = await page.context().cookies();
        await route.fetch();
        await page.context().addCookies(before);
        await route.abort('connectionreset');
        dropped();
      } else {
        await route.continue();
      }
    });
    await page.reload();
    await answerDropped;
    await page.unroute(refreshCall);
    // The browser still holds the old cookie: the next load presents it again within the grace window.
    await page.reload();
    await expect(page).toHaveURL(/\/profile/);
    await expect(page.getByTestId('user-menu')).toBeVisible();
    await expect(page.getByTestId('session-row').first()).toBeVisible();
  });

  test('signing out in one tab signs out the other', async ({ browser }) => {
    const context = await browser.newContext();
    const a = await context.newPage();
    await signIn(a, USERS.viewer.email);
    await expect(a).toHaveURL(/\/overview/);
    const b = await context.newPage();
    await b.goto('/tasks');
    await expect(b).toHaveURL(/\/tasks/);
    await a.getByTestId('user-menu').click();
    await a.getByTestId('logout').click();
    await expect(a).toHaveURL(/\/auth\/login/);
    await expect(b).toHaveURL(/\/auth\/login/);
    await context.close();
  });

  test('a user with a temporary password must change it first', async ({ page }) => {
    await signIn(page, USERS.fresh.email);
    await expect(page).toHaveURL(/\/auth\/change-password/);
    await page.goto('/tasks');
    await expect(page).toHaveURL(/\/auth\/change-password/);
    await page.locator('input[formcontrolname="current"]').fill(PASSWORD);
    await page.locator('input[formcontrolname="password"]').fill('Fresh#Password2027');
    // SF-01: the confirmation is checked live while typing.
    const confirm = page.locator('input[formcontrolname="confirm"]');
    const match = page.getByTestId('password-match');
    await confirm.fill('Fresh#Pass');
    await expect(match).toHaveAttribute('data-state', 'typing');
    await confirm.fill('Fresh#Password2028');
    await expect(match).toHaveAttribute('data-state', 'mismatch');
    await expect(match).toContainText('كلمتا المرور غير متطابقتين');
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/auth\/change-password/);
    await expect(confirm).toBeFocused();
    await confirm.fill('Fresh#Password2027');
    await expect(match).toHaveAttribute('data-state', 'match');
    await expect(match).toContainText('كلمتا المرور متطابقتان');
    // The eye button shows what was typed.
    await page.getByTestId('password-toggle').last().click();
    await expect(confirm).toHaveAttribute('type', 'text');
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/overview/);
    await page.goto('/tasks');
    await expect(page).toHaveURL(/\/tasks/);
  });
});

test('saving my account keeps my phone number', async ({ page }) => {
  await signIn(page, USERS.viewer.email);
  await expect(page).toHaveURL(/\/overview/);
  await page.goto('/profile');
  const phone = page.locator('input[formcontrolname="phoneNumber"]');
  await expect(phone).toHaveValue(USERS.viewer.phone);
  await page.locator('input[formcontrolname="firstNameEn"]').fill('Viewer2');
  await page.locator('button[type="submit"]').first().click();
  await expect(page.locator('mat-snack-bar-container')).toBeVisible();
  await page.reload();
  await expect(phone).toHaveValue(USERS.viewer.phone);
  await expect(page.locator('input[formcontrolname="firstNameEn"]')).toHaveValue('Viewer2');
});

test.describe('administration', () => {
  async function newAdminPage(browser: Browser): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, USERS.manager.email);
    await expect(page).toHaveURL(/\/overview/);
    return page;
  }

  test('admin creates a user, who must change the temporary password and then sees their menu', async ({ browser }) => {
    const admin = await newAdminPage(browser);
    await admin.goto('/admin/users');
    await admin.getByTestId('new-user').click();
    const dialog = admin.locator('mat-dialog-container');
    await dialog.locator('input[formcontrolname="email"]').fill('created@e2e.test');
    await dialog.locator('input[data-field="firstNameAr"]').fill('اختبار');
    await dialog.locator('input[data-field="lastNameAr"]').fill('المنشأ');
    await dialog.locator('input[data-field="firstNameEn"]').fill('Test');
    await dialog.locator('input[data-field="lastNameEn"]').fill('Created');
    await dialog.getByTestId('gender-female').click();
    // Feature 03: a job title is required. The default titles' roles are not in the e2e database, so it adds none.
    await dialog.getByTestId('job-title-select').click();
    await admin.locator('mat-option').first().click();
    await dialog.locator('mat-select[formcontrolname="roleIds"]').click();
    await admin.locator('mat-option').filter({ hasText: 'مطلع الاختبار' }).click();
    await admin.keyboard.press('Escape');
    await dialog.locator('button[type="submit"]').click();
    const temp = (await admin.getByTestId('temp-password').innerText()).trim();
    expect(temp.length).toBeGreaterThanOrEqual(10);
    await admin.context().close();

    const user = await (await browser.newContext()).newPage();
    await signIn(user, 'created@e2e.test', temp);
    await expect(user).toHaveURL(/\/auth\/change-password/);
    await user.locator('input[formcontrolname="current"]').fill(temp);
    await user.locator('input[formcontrolname="password"]').fill('Created#Pass2027');
    await user.locator('input[formcontrolname="confirm"]').fill('Created#Pass2027');
    await user.locator('button[type="submit"]').click();
    await expect(user).toHaveURL(/\/overview/);
    expect(await navRoutes(user)).toEqual(['/approvals', '/overview', '/performance', '/tasks', '/work-items']);
    await user.context().close();
  });

  test('a matrix change reaches the member on their next request', async ({ browser }) => {
    const viewer = await (await browser.newContext()).newPage();
    await signIn(viewer, USERS.viewer.email);
    await expect(viewer).toHaveURL(/\/overview/);
    await viewer.goto('/inbox');
    await expect(viewer).toHaveURL(/\/forbidden/);

    const admin = await newAdminPage(browser);
    await admin.goto('/admin/roles');
    const cell = admin.locator('[data-testid="matrix-cell"][data-role="e2e_viewer"][data-permission="inbox.read"]');
    await expect(cell).toHaveAttribute('aria-pressed', 'false');
    await cell.click();
    await expect(cell).toHaveAttribute('aria-pressed', 'true');
    await expect(admin.locator('mat-snack-bar-container')).toBeVisible();

    // Any API call with the old token gets 401 permissions_changed; the app refreshes and gets the new permissions.
    // In-app navigation (no reload): the profile page's API call meets the stale token, the app refreshes once
    // and the menu updates with the new permission.
    await viewer.getByTestId('user-menu').click();
    await viewer.locator('.mat-mdc-menu-panel a[href="/profile"]').click();
    await expect(viewer.getByTestId('session-row').first()).toBeVisible();
    await expect(viewer.locator('[data-testid="nav-link"][data-route="/inbox"]')).toBeVisible();
    await viewer.context().close();
    await admin.context().close();
  });
});
