import { APIRequestContext, Browser, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Restricted records end to end (feature 11, 09): assigned people read without the permission; the department manager opens and approves everything. */

const API = process.env['E2E_API'] ?? 'http://localhost:5180';
const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);

type Ref = { id: string; reference: string; version: number };
let owner: { ctx: APIRequestContext; token: string };
const pages: Page[] = [];

async function post<T>(url: string, data: unknown): Promise<T> {
  const r = await owner.ctx.post(url, { data, headers: { Authorization: `Bearer ${owner.token}` } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()) as T;
}

const restrictedItem = (title: string, people: { viewerIds?: string[]; onlyMe?: boolean }) => post<Ref>('/api/work-items', {
  title, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: userId(USERS.coReg.email), memberIds: [], viewerIds: [], priority: 'medium',
  confidentiality: 'restricted', startDate: null, dueDate: null, onlyMe: false, ...people,
});

async function as(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({ locale: 'en-GB' });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  const page = await ctx.newPage();
  pages.push(page);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await page.goto('/overview');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  return page;
}

test.beforeAll(async () => {
  psql(`UPDATE lawms.users SET preferred_language = 'en' WHERE email LIKE 'rr.%'`);
  const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Origin: 'http://localhost:4200', 'X-LAWMS-CSRF': '1' } });
  const r = await ctx.post('/api/auth/login', { data: { email: USERS.coReg.email, password: PASSWORD } });
  expect(r.ok(), await r.text()).toBeTruthy();
  owner = { ctx, token: (await r.json()).accessToken };
});
test.afterEach(async () => { for (const p of pages.splice(0)) await p.context().close(); });
test.afterAll(async () => { await owner.ctx.dispose(); });

test('someone with no permission opens the restricted item they are assigned to, and nothing else', async ({ browser }) => {
  const mine = await restrictedItem('Settlement shared with a guest', { viewerIds: [userId(USERS.rrPlain.email)] });
  const other = await restrictedItem('Settlement kept private', { onlyMe: true });

  const page = await as(browser, USERS.rrPlain.email);
  await page.goto(`/work-items/${mine.reference}`);
  await expect(page.getByTestId('wi-heading')).toHaveText('Settlement shared with a guest');
  await expect(page.getByTestId('action-close')).toHaveCount(0);
  await page.goto(`/work-items/${other.reference}`);
  await expect(page.getByTestId('wi-missing')).toBeVisible();
  await page.goto('/work-items');
  await expect(page).toHaveURL(/\/forbidden/);
});

test('the department manager opens a restricted item without being on it, and is named under who can see it', async ({ browser }) => {
  const item = await restrictedItem('Private dispute', { onlyMe: true });
  const page = await as(browser, USERS.rrMgr.email);
  await page.goto(`/work-items/${item.reference}`);
  await expect(page.getByTestId('wi-heading')).toHaveText('Private dispute');
  await page.getByTestId('action-more').first().click();
  await page.getByTestId('action-manage_people').click();
  await expect(page.getByTestId('who-can-see')).toContainText('and the department manager');
});

test("the department manager's own letter is approved by default", async ({ browser }) => {
  const page = await as(browser, USERS.rrMgr.email);
  await page.goto('/correspondence/new?type=outgoing');
  await page.getByTestId('letter-subject').fill('Notice from the head');
  await page.getByTestId('letter-party').fill('City council');
  await page.getByTestId('letter-file-input').setInputFiles({ name: 'notice.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notice\n') });
  await page.getByTestId('letter-save').click();
  await expect(page.getByTestId('letter-heading')).toHaveText('Notice from the head');
  const submit = page.getByTestId('action-submit').first();
  if (!(await submit.isVisible())) await page.getByTestId('action-more').first().click();
  await submit.click();
  await expect(page.getByTestId('by-default')).toBeVisible();
  await expect(page.getByTestId('letter-approver')).toHaveCount(0);
  // They may still ask someone.
  await page.getByTestId('ask-anyway').check();
  await expect(page.getByTestId('letter-approver')).toBeVisible();
  await page.getByTestId('ask-anyway').uncheck();
  await page.getByTestId('submit-confirm').click();
  await expect(page.getByTestId('letter-status').first()).toHaveText('Approved');
  await expect(page.getByTestId('by-default')).toHaveText('Approved by default');
  await expect(page.locator('body')).toContainText('submitted it · approved by default');
});

test('the full access permission is locked in the role table', async ({ browser }) => {
  const page = await as(browser, USERS.rrMgr.email);
  await page.goto('/admin/roles');
  const cell = page.locator('[data-permission="records.full_access"]').first();
  if (!(await cell.isVisible())) await page.getByRole('tab').last().click();
  await expect(cell).toBeDisabled();
});
