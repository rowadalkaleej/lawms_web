import { Browser, BrowserContext, Locator, Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 07: inbox and routing end to end against the real API (07 06-frontend §5). */

type Viewport = { width: number; height: number };
const opened: Page[] = [];

async function context(browser: Browser, viewport?: Viewport): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'en-GB', ...(viewport ? { viewport } : {}) });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  return ctx;
}

async function asUser(browser: Browser, email: string, viewport?: Viewport): Promise<Page> {
  const page = await (await context(browser, viewport)).newPage();
  opened.push(page);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await page.goto('/overview');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  return page;
}

function sql(query: string): string {
  return execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-c', query], { encoding: 'utf8' }).trim();
}

async function pickPerson(scope: Page | Locator, testId: string, search: string): Promise<void> {
  const input = scope.getByTestId(testId);
  await input.click();
  await input.fill(search);
  const page = 'page' in scope ? scope.page() : scope;
  await page.getByTestId('person-option').filter({ hasText: search }).first().click();
}

async function createItem(page: Page, title: string, members: string[] = [], level: 'internal' | 'restricted' = 'internal'): Promise<string> {
  await page.goto('/work-items');
  await page.getByTestId('new-work-item').click();
  const panel = page.getByTestId('side-panel');
  await panel.getByTestId('wi-title').fill(title);
  await panel.getByTestId('wi-category').click();
  await page.getByRole('option', { name: 'Contract review' }).click();
  if (level !== 'internal') await panel.getByTestId(`level-${level}`).click();
  for (const m of members) await pickPerson(panel, 'wi-members', m);
  if (level !== 'internal' && !members.length) await panel.getByTestId('wi-only-me').click();
  await panel.getByTestId('create-save').click();
  const ref = panel.getByTestId('wi-reference');
  await expect(ref).toHaveText(/^WI-\d{4}-\d{4}$/);
  return (await ref.textContent())!.trim();
}

/** Opens the record page, presses Route and fills the send dialog. */
async function route(page: Page, url: string, purpose: string, people: string[], text: string | null, confirmAdd = false): Promise<Locator> {
  await page.goto(url);
  await page.getByTestId('route-record').first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByTestId(`purpose-${purpose}`).click();
  for (const p of people) await pickPerson(dlg, 'rt-recipients', p);
  if (text) await dlg.getByTestId('rt-instructions').fill(text);
  if (confirmAdd) await dlg.getByTestId('rt-add-members').locator('input').check();
  return dlg;
}

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\binbox\.[a-z]|errors\.Routing/);
}

test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.context().close();
});

test.afterAll(() => {
  sql('TRUNCATE lawms.routings, lawms.routing_sends, lawms.routing_counters, lawms.tasks, lawms.task_counters, lawms.work_items, lawms.work_item_people,'
    + ' lawms.work_item_activities, lawms.work_item_counters, lawms.pending_actions, lawms.notifications CASCADE');
});

test('send for action to two people: one completes with a response, the other returns it; the sender sees both', async ({ browser }) => {
  const a = await asUser(browser, USERS.inboxA.email);
  const item = await createItem(a, `Lease renewal ${Date.now()}`, ['Recipient', 'Helper']);
  const dlg = await route(a, `/work-items/${item}`, 'action', ['Recipient', 'Helper'], 'Check clause 7 before Thursday');
  await expect(dlg.getByTestId('picked-state').first()).toHaveAttribute('data-state', 'ok');
  await dlg.getByTestId('rt-send').click();
  await expect(dlg).toBeHidden();
  await a.goto(`/work-items/${item}?tab=routings`);
  await expect(a.getByTestId('routing-history').getByTestId('history-row')).toHaveCount(2);
  await noRawKeys(a);

  const b = await asUser(browser, USERS.inboxB.email);
  await expect(b.getByTestId('nav-badge').first()).toHaveText(/\d+/);
  await b.goto('/inbox?tab=pending');
  const row = b.getByTestId('inbox-row').filter({ hasText: 'Lease renewal' });
  await expect(row).toBeVisible();
  await row.getByTestId('row-acknowledge').click();
  await row.getByTestId('inbox-row-link').click();
  const panel = b.getByTestId('side-panel');
  await expect(panel.getByTestId('rt-instructions')).toHaveText('Check clause 7 before Thursday');
  await panel.getByTestId('rt-action-start').click();
  await expect(panel.getByTestId('rt-status').first()).toHaveText('In action');
  await panel.getByTestId('rt-action-complete').click();
  await b.getByTestId('reason-input').fill('Clause 7 is fine, no changes needed.');
  await b.getByTestId('reason-confirm').click();
  await expect(panel.getByTestId('rt-response')).toContainText('Clause 7 is fine');
  await noRawKeys(b);

  const c = await asUser(browser, USERS.inboxC.email);
  await c.goto('/inbox?tab=pending');
  await c.getByTestId('inbox-row').filter({ hasText: 'Lease renewal' }).getByTestId('inbox-row-link').click();
  await c.getByTestId('side-panel').getByTestId('rt-action-return').click();
  await c.getByTestId('reason-input').fill('I am not on this contract.');
  await c.getByTestId('reason-confirm').click();
  await expect(c.getByTestId('side-panel').getByTestId('rt-returned')).toContainText('I am not on this contract.');

  await a.goto('/inbox?tab=sent');
  const sent = a.getByTestId('sent-row').filter({ hasText: item });
  await expect(sent).toContainText('1 of 2 completed');
  await expect(sent).toContainText('1 returned');
  await a.goto('/inbox?tab=returned');
  await expect(a.getByTestId('inbox-row').filter({ hasText: 'Lease renewal' })).toBeVisible();
});

test('forward makes a chain; information is read when opened', async ({ browser }) => {
  const a = await asUser(browser, USERS.inboxA.email);
  const item = await createItem(a, `Board minutes ${Date.now()}`, ['Recipient', 'Helper']);
  const dlg = await route(a, `/work-items/${item}`, 'response', ['Recipient'], 'Please summarise the minutes');
  await dlg.getByTestId('rt-send').click();
  await expect(dlg).toBeHidden();

  const b = await asUser(browser, USERS.inboxB.email);
  await b.goto('/inbox?tab=pending');
  await b.getByTestId('inbox-row').filter({ hasText: 'Board minutes' }).getByTestId('inbox-row-link').click();
  const panel = b.getByTestId('side-panel');
  await panel.getByTestId('rt-action-forward').click();
  const fwd = b.getByRole('dialog');
  await fwd.getByTestId('purpose-information').click();
  await pickPerson(fwd, 'rt-recipients', 'Helper');
  await fwd.getByTestId('rt-send').click();
  await expect(fwd).toBeHidden();
  await expect(panel.getByTestId('rt-chain')).toContainText('Forwarded');

  const c = await asUser(browser, USERS.inboxC.email);
  await c.goto('/inbox?tab=information');
  await c.getByTestId('inbox-row').filter({ hasText: 'Board minutes' }).getByTestId('inbox-row-link').click();
  await expect(c.getByTestId('side-panel').getByTestId('rt-status').first()).toHaveText('Completed');
  await expect(c.getByTestId('side-panel').getByTestId('rt-chain')).toContainText('Forwarded from');
});

test('a restricted item: the owner adds an outsider as a member; a member cannot', async ({ browser }) => {
  const a = await asUser(browser, USERS.inboxA.email);
  const item = await createItem(a, `Settlement draft ${Date.now()}`, ['Recipient'], 'restricted');
  const dlg = await route(a, `/work-items/${item}`, 'action', ['Visitor'], null);
  await expect(dlg.getByTestId('picked-state')).toHaveAttribute('data-state', 'will_be_added');
  await dlg.getByTestId('rt-send').click();
  await expect(dlg.getByTestId('rt-send')).toBeVisible();
  await dlg.getByTestId('rt-add-members').locator('input').check();
  await dlg.getByTestId('rt-send').click();
  await expect(dlg).toBeHidden();

  const b = await asUser(browser, USERS.inboxB.email);
  const dlg2 = await route(b, `/work-items/${item}`, 'information', ['Helper'], null);
  await expect(dlg2.getByTestId('picked-state')).toHaveAttribute('data-state', 'refused');
  await expect(dlg2.getByTestId('rt-refused')).toBeVisible();
  await noRawKeys(b);
});

test('task delegation: the delegate sees the banner and the assignee actions', async ({ browser }) => {
  const a = await asUser(browser, USERS.inboxA.email);
  await a.goto('/tasks/new');
  await a.getByTestId('task-title').fill(`Draft reply ${Date.now()}`);
  await pickPerson(a, 'task-assignee', 'Sender');
  await a.getByTestId('task-create-save').click();
  await expect(a).toHaveURL(/\/tasks\/TSK-\d{4}-\d{5}$/);
  const ref = (await a.getByTestId('task-reference').textContent())!.trim();
  const dlg = await route(a, `/tasks/${ref}`, 'delegation', ['Helper'], 'Cover this while I am away');
  await dlg.getByTestId('rt-send').click();
  await expect(dlg).toBeHidden();
  await expect(a.getByTestId('delegation-banner')).toContainText('Delegated to');

  const c = await asUser(browser, USERS.inboxC.email);
  await c.goto(`/tasks/${ref}`);
  await expect(c.getByTestId('delegation-banner')).toContainText('You are working on this for');
  await expect(c.getByTestId('action-start')).toBeVisible();
});

test('inbox settings: the admin turns forwarding off', async ({ browser }) => {
  const m = await asUser(browser, USERS.inboxMgr.email);
  await m.goto('/admin/configuration');
  await m.getByRole('tab', { name: 'Inbox' }).click();
  await m.getByTestId('inbox-set-max').fill('10');
  await m.getByTestId('inbox-set-forward').getByRole('switch').click();
  await m.getByTestId('inbox-set-save').click();
  await expect(m.getByTestId('inbox-set-save')).toBeDisabled();
  expect(sql('SELECT max_recipients || \',\' || allow_forward FROM lawms.inbox_settings')).toBe('10,false');
  // Back to the defaults through the screen (the API caches the settings).
  await m.getByTestId('inbox-set-max').fill('20');
  await m.getByTestId('inbox-set-forward').getByRole('switch').click();
  await m.getByTestId('inbox-set-save').click();
  await expect(m.getByTestId('inbox-set-save')).toBeDisabled();
  expect(sql('SELECT max_recipients || \',\' || allow_forward FROM lawms.inbox_settings')).toBe('20,true');
});
