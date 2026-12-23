import { Browser, BrowserContext, Locator, Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 06: tasks, board and calendar end to end against the real API (06 06-frontend §12). */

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

/** The API's "today" (the organisation's time zone), plus days. */
function day(offset: number): string {
  return sql(`SELECT to_char((now() AT TIME ZONE COALESCE((SELECT time_zone FROM lawms.working_time_settings LIMIT 1), 'Asia/Riyadh'))::date + ${offset}, 'YYYY-MM-DD')`);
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

interface NewTask { title: string; item?: string; due?: string; assignee?: string; reviewer?: string; checklist?: string[]; }

/** Fills the new-task form (panel or page) and returns the new task's reference from its page. */
async function fillTask(page: Page, scope: Locator | Page, t: NewTask): Promise<string> {
  await scope.getByTestId('task-title').fill(t.title);
  if (t.item) {
    await scope.getByTestId('task-item').fill(t.item);
    await page.getByTestId('task-item-option').first().click();
  }
  if (t.assignee) await pickPerson(scope, 'task-assignee', t.assignee);
  if (t.due) await scope.getByTestId('task-due').fill(t.due);
  if (t.reviewer) {
    await scope.getByTestId('task-requires-review').getByRole('switch').click();
    await pickPerson(scope, 'task-reviewer', t.reviewer);
  }
  for (const line of t.checklist ?? []) {
    await scope.getByTestId('task-check-line').fill(line);
    await scope.getByTestId('task-check-line').press('Enter');
  }
  await scope.getByTestId('task-create-save').click();
  await expect(page).toHaveURL(/\/tasks\/TSK-\d{4}-\d{5}$/);
  const ref = page.getByTestId('task-reference');
  await expect(ref).toHaveText(/^TSK-\d{4}-\d{5}$/);
  return (await ref.textContent())!.trim();
}

async function action(page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('task-actions')).toBeVisible();
  const direct = page.getByTestId(`action-${name}`).first();
  if (await direct.isVisible()) { await direct.click(); return; }
  await page.getByTestId('action-more').first().click();
  await page.getByRole('menuitem').and(page.getByTestId(`action-${name}`)).click();
}

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\btasks\.[a-z]|\bcalendar\.[a-z]|errors\.(Task|Calendar)/);
}

test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.context().close();
});

// The work items made here are internal (everyone with work_items.read sees them): leave none behind for the other specs.
test.afterAll(() => {
  sql('TRUNCATE lawms.tasks, lawms.task_series, lawms.calendar_events, lawms.task_counters, lawms.work_items, lawms.work_item_people,'
    + ' lawms.work_item_activities, lawms.work_item_counters, lawms.pending_actions, lawms.notifications CASCADE');
});

test('a task made on a work item, with a Markdown description, shows in the list, on the board and in the calendar', async ({ browser }) => {
  const page = await asUser(browser, USERS.tkWorker.email);
  const item = await createItem(page, `Supplier contract ${Date.now()}`);
  await page.goto(`/work-items/${item}?tab=tasks`);
  await page.getByTestId('wi-task-new').click();
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByTestId('task-item-picked')).toContainText(item);
  // The description editor: the toolbar writes Markdown and the preview renders it.
  const md = panel.getByTestId('md-input');
  await md.fill('Check the penalty clause');
  await md.selectText();
  await panel.getByTestId('md-bold').click();
  await expect(md).toHaveValue('**Check the penalty clause**');
  await panel.getByTestId('md-preview').click();
  await expect(panel.getByTestId('md-rendered').locator('strong')).toHaveText('Check the penalty clause');
  const due = day(3);
  const title = `Review penalties ${Date.now()}`;
  const ref = await fillTask(page, panel, { title, due, checklist: ['Read clause 12'] });
  await expect(page.getByTestId('task-heading')).toHaveText(title);
  await expect(page.locator('.lawms-md strong').first()).toHaveText('Check the penalty clause');
  await noRawKeys(page);

  // List: My tasks (the worker can't assign, so the task is theirs).
  await page.goto('/tasks');
  await expect(page.getByTestId('task-row').filter({ hasText: ref })).toBeVisible();
  // Board: in "To do".
  await page.goto('/tasks/board');
  await expect(page.getByTestId('col-todo').getByTestId(`card-${ref}`)).toBeVisible();
  // Calendar: on its due date (month and agenda).
  await page.goto(`/calendar?date=${due}`);
  await expect(page.getByTestId('cal-month').getByTestId('entry-task').filter({ hasText: title })).toBeVisible();
  await page.getByTestId('cal-view-agenda').click();
  await expect(page.getByTestId('cal-agenda').getByTestId('entry-task').filter({ hasText: title })).toBeVisible();
  await noRawKeys(page);
  // The item's Tasks tab lists it.
  await page.goto(`/work-items/${item}?tab=tasks`);
  await expect(page.getByTestId('wi-task-row').filter({ hasText: ref })).toBeVisible();
});

test('board: drag a card to In progress; columns it may not enter refuse it; Move to… finishes it', async ({ browser }) => {
  const page = await asUser(browser, USERS.tkWorker.email);
  await page.goto('/tasks/new');
  const title = `Draft reply ${Date.now()}`;
  const ref = await fillTask(page, page, { title });
  await page.goto('/tasks/board');
  const card = page.getByTestId(`card-${ref}`);
  await expect(page.getByTestId('col-todo').getByTestId(`card-${ref}`)).toBeVisible();

  // Drag with the mouse (CDK needs small steps). While dragging, "In review" is dimmed: no review on this task.
  const from = (await card.boundingBox())!;
  const to = (await page.getByTestId('col-in_progress').locator('.drop').boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 50, from.y + 30, { steps: 5 });
  await expect(page.getByTestId('col-in_review')).toHaveClass(/refused/);
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 20 });
  await page.mouse.up();
  await expect(page.getByTestId('col-in_progress').getByTestId(`card-${ref}`)).toBeVisible();
  expect(sql(`SELECT status FROM lawms.tasks WHERE reference = '${ref}'`)).toBe('in_progress');

  // Keyboard way: the card's "Move to…" menu offers only what the server allows.
  await page.getByTestId('col-in_progress').getByTestId(`card-${ref}`).getByTestId('card-move').click();
  await expect(page.getByTestId('move-in_review')).toHaveCount(0);
  await page.getByTestId('move-done').click();
  await expect(page.getByTestId('col-done').getByTestId(`card-${ref}`)).toBeVisible();
  expect(sql(`SELECT status FROM lawms.tasks WHERE reference = '${ref}'`)).toBe('done');
});

test('review: the lead assigns with a reviewer, the reviewer asks for changes, then approves', async ({ browser }) => {
  const lead = await asUser(browser, USERS.tkLead.email);
  const item = await createItem(lead, `Lease audit ${Date.now()}`, ['Worker', 'Checker']);
  await lead.goto('/tasks/new');
  const ref = await fillTask(lead, lead, { title: `Audit the lease ${Date.now()}`, item, assignee: 'Worker', reviewer: 'Checker' });

  const worker = await asUser(browser, USERS.tkWorker.email);
  await worker.goto(`/tasks/${ref}`);
  await action(worker, 'start');
  await expect(worker.getByTestId('task-status').first()).toHaveText('In progress');
  await action(worker, 'submit_review');
  await worker.getByTestId('person-note').fill('Ready for a look');
  await worker.getByTestId('person-save').click();
  await expect(worker.getByTestId('task-status').first()).toHaveText('In review');

  const reviewer = await asUser(browser, USERS.tkReviewer.email);
  await reviewer.goto(`/tasks/${ref}`);
  await expect(reviewer.getByTestId('review-bar')).toBeVisible();
  await reviewer.getByTestId('review-changes').click();
  await reviewer.getByTestId('changes-note').fill('Add the renewal date');
  await reviewer.getByTestId('changes-send').click();
  await expect(reviewer.getByTestId('task-status').first()).toHaveText('In progress');

  await worker.reload();
  await action(worker, 'submit_review');
  await worker.getByTestId('person-save').click();
  await expect(worker.getByTestId('task-status').first()).toHaveText('In review');

  await reviewer.reload();
  await reviewer.getByTestId('review-approve').click();
  await expect(reviewer.getByTestId('task-status').first()).toHaveText('Done');
  await noRawKeys(reviewer);
});

test('calendar: a legal date needs a second person; the verifier confirms it', async ({ browser }) => {
  const lead = await asUser(browser, USERS.tkLead.email);
  const date = day(5);
  await lead.goto(`/calendar?date=${date}`);
  await lead.getByTestId('new-event').click();
  const panel = lead.getByTestId('side-panel');
  const title = `Appeal deadline ${Date.now()}`;
  await panel.getByTestId('event-title').fill(title);
  await panel.getByTestId('event-type').click();
  await lead.getByRole('option', { name: 'Legal date' }).click();
  await panel.getByTestId('event-date').fill(date);
  await panel.getByTestId('event-verifier').click();
  await lead.getByRole('option', { name: /Checker/ }).click();
  await panel.getByTestId('event-source').fill('Court notice dated 2 December');
  await panel.getByTestId('event-save').click();
  await expect(panel).toBeHidden();
  const entry = lead.getByTestId('cal-month').getByTestId('entry-event').filter({ hasText: title });
  await expect(entry).toBeVisible();
  expect(sql(`SELECT verification FROM lawms.calendar_events WHERE title = '${title}'`)).toBe('not_verified');

  const reviewer = await asUser(browser, USERS.tkReviewer.email);
  const id = sql(`SELECT id FROM lawms.calendar_events WHERE title = '${title}'`);
  // The notification link: /calendar?date=…&event=… opens the event.
  await reviewer.goto(`/calendar?date=${date}&event=${id}`);
  const rpanel = reviewer.getByTestId('side-panel');
  await rpanel.getByTestId('event-verify').click();
  await expect(reviewer.getByTestId('verify-source')).toHaveText('Court notice dated 2 December');
  await reviewer.getByTestId('verify-confirm').click();
  await expect(rpanel.getByTestId('event-verified')).toBeVisible();
  expect(sql(`SELECT verification FROM lawms.calendar_events WHERE id = '${id}'`)).toBe('verified');
  await noRawKeys(reviewer);
});

test('a task on a restricted item stays hidden from people outside the item', async ({ browser }) => {
  const lead = await asUser(browser, USERS.tkLead.email);
  const item = await createItem(lead, `Internal investigation ${Date.now()}`, [], 'restricted');
  await lead.goto(`/work-items/${item}?tab=tasks`);
  await lead.getByTestId('wi-task-new').click();
  const ref = await fillTask(lead, lead.getByTestId('side-panel'), { title: `Interview witnesses ${Date.now()}` });

  const outsider = await asUser(browser, USERS.tkOutsider.email);
  await outsider.goto(`/tasks/${ref}`);
  await expect(outsider.getByTestId('task-error')).toBeVisible();
  await outsider.goto('/tasks/board');
  await expect(outsider.getByTestId('board')).toBeVisible();
  await expect(outsider.getByTestId(`card-${ref}`)).toHaveCount(0);
});

test('phone: the tasks list, board columns and calendar agenda', async ({ browser }) => {
  const page = await asUser(browser, USERS.tkWorker.email, { width: 390, height: 844 });
  await page.goto('/tasks');
  await expect(page.getByTestId('view-board')).toBeVisible();
  await page.getByTestId('view-board').click();
  await expect(page.getByTestId('board')).toBeVisible();
  await page.getByTestId('view-calendar').click();
  await expect(page.getByTestId('cal-agenda')).toBeVisible();
  await noRawKeys(page);
});
