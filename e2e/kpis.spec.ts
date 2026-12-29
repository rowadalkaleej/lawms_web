import { APIRequestContext, Browser, BrowserContext, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 08: workload, performance, evaluation, delay excuses, time and KPI settings against the real API (08 06-frontend §8). */

const API = process.env['E2E_API'] ?? 'http://localhost:5180';
const opened: Page[] = [];

const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

type Ref = { id: string; reference: string };

class Client {
  private constructor(private readonly ctx: APIRequestContext, private readonly token: string) {}

  static async signIn(email: string): Promise<Client> {
    const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Origin: 'http://localhost:4200', 'X-LAWMS-CSRF': '1' } });
    const r = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return new Client(ctx, (await r.json()).accessToken);
  }

  async call<T = unknown>(method: 'GET' | 'POST' | 'PUT', url: string, data?: unknown): Promise<T> {
    const r = await this.ctx.fetch(url, { method, data, headers: { Authorization: `Bearer ${this.token}` } });
    expect(r.ok(), `${method} ${url}: ${await r.text()}`).toBeTruthy();
    return (r.status() === 204 ? undefined : await r.json().catch(() => undefined)) as T;
  }

  async task(body: Record<string, unknown>): Promise<Ref> {
    return this.call('POST', '/api/tasks', {
      description: null, workItemId: null, parentId: null, assigneeId: null, requiresReview: false, reviewerId: null, participantIds: null, priority: 'medium',
      complexity: 'moderate', startDate: null, dueDate: null, estimatedHours: null, checklist: null, recurrence: null, keepHiddenUntilStart: false,
      typeId: lookup('task_types', 'e2e_review'), confirmAddToWorkItem: true, ...body,
    });
  }

  async version(reference: string): Promise<number> { return (await this.call<{ version: number }>('GET', `/api/tasks/${reference}`)).version; }

  async step(t: Ref, route: string, body: Record<string, unknown> = {}): Promise<void> {
    await this.call('POST', `/api/tasks/${t.id}/${route}`, { reason: null, actualHours: null, ...body, version: await this.version(t.reference) });
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

async function asUser(browser: Browser, email: string): Promise<Page> {
  const ctx: BrowserContext = await browser.newContext({ locale: 'en-GB' });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  const page = await ctx.newPage();
  opened.push(page);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('user-menu')).toBeVisible();
  return page;
}

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\b(kpi|workload|performance|dashboard|evaluation|excuse|time)\.[a-z]+[A-Za-z.]*\b|errors\.Kpi/);
}

const ids = () => ({ lead: userId(USERS.kpiLead.email), worker: userId(USERS.kpiWorker.email), helper: userId(USERS.kpiHelper.email), mgr: userId(USERS.kpiMgr.email) });

async function item(title: string): Promise<Ref> {
  const id = ids();
  return mgr.call<Ref>('POST', '/api/work-items', {
    title, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: id.lead, memberIds: [id.worker, id.helper],
    viewerIds: [], priority: 'medium', confidentiality: 'internal', startDate: day(-30), dueDate: day(30),
  });
}

/** API clients signed in once: the API allows 5 sign-ins per account per minute. */
let mgr: Client;
let worker: Client;

test.beforeAll(async () => {
  mgr = await Client.signIn(USERS.kpiMgr.email);
  worker = await Client.signIn(USERS.kpiWorker.email);
});

test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.context().close();
});

test.afterAll(async () => {
  await mgr?.dispose();
  await worker?.dispose();
  psql('TRUNCATE lawms.kpi_facts, lawms.task_evaluations, lawms.task_delay_excuses, lawms.task_time_entries, lawms.kpi_person_capacity,'
    + ' lawms.kpi_targets, lawms.tasks, lawms.task_counters, lawms.work_items, lawms.work_item_people, lawms.work_item_counters, lawms.deleted_records,'
    + ' lawms.pending_actions, lawms.notifications CASCADE');
});

test('lead sees the workload and moves a task to another person in the side panel', async ({ browser }) => {
  const id = ids();
  const wi = await item('KPI e2e redistribute');
  const a = await mgr.task({ title: 'KPI move me', workItemId: wi.id, assigneeId: id.worker, complexity: 'complex', dueDate: day(3) });
  await mgr.task({ title: 'KPI keep me', workItemId: wi.id, assigneeId: id.worker, complexity: 'complex', dueDate: day(4) });

  const page = await asUser(browser, USERS.kpiLead.email);
  await page.goto('/workload');
  const row = page.getByTestId('workload-row').filter({ hasText: 'Doer' });
  await expect(row).toBeVisible();
  await expect(row.getByTestId('load-chip')).toBeVisible();
  await row.click();
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByTestId('pw-points')).toContainText('6');
  await expect(panel.getByTestId('pw-task')).toHaveCount(2);
  await panel.getByTestId('pw-redistribute').click();
  const lines = panel.getByTestId('redistribute-row');
  await expect(lines).toHaveCount(2);
  const i = (await lines.first().textContent())!.includes('KPI move me') ? 0 : 1;
  await panel.getByTestId(`redistribute-pick-${i}`).click();
  await page.getByTestId('candidate-option').filter({ hasText: 'Backup' }).click();
  await panel.getByTestId('redistribute-apply').click();
  await expect(panel).toBeHidden();
  await expect.poll(() => psql(`SELECT assignee_id FROM lawms.tasks WHERE id = '${a.id}'`)).toBe(id.helper);
  await noRawKeys(page);

  // X9: load chips next to names in the task assignee picker (workload.view holder).
  await page.goto('/tasks/new');
  await page.getByTestId('task-assignee').fill('Backup');
  await expect(page.getByTestId('person-option').filter({ hasText: 'Backup' }).getByTestId('load-chip')).toBeVisible();
});

test('worker asks to excuse a late task and the lead approves it', async ({ browser }) => {
  const id = ids();
  const wi = await item('KPI e2e excuse');
  const late = await mgr.task({ title: 'KPI late task', workItemId: wi.id, assigneeId: id.worker, startDate: day(-10), dueDate: day(-2) });
  await worker.step(late, 'start');
  await worker.step(late, 'complete');

  const page = await asUser(browser, USERS.kpiWorker.email);
  await page.goto(`/tasks/${late.reference}`);
  const form = page.getByTestId('excuse-form');
  await expect(form).toBeVisible();
  await form.locator('[data-testid^="excuse-kind-"]').first().click();
  await form.getByTestId('excuse-reason').fill('Waiting for the court papers.');
  await form.getByTestId('excuse-send').click();
  await expect(page.getByTestId('excuse-box')).toHaveAttribute('data-state', 'pending');
  await noRawKeys(page);

  const lp = await asUser(browser, USERS.kpiLead.email);
  await lp.goto(`/tasks/${late.reference}`);
  await lp.getByTestId('excuse-note').fill('Accepted.');
  await lp.getByTestId('excuse-approve').click();
  await expect(lp.getByTestId('excuse-box')).toHaveAttribute('data-state', 'approved');
});

test('lead evaluates a finished task and the worker assesses themself', async ({ browser }) => {
  const id = ids();
  const wi = await item('KPI e2e evaluation');
  const t = await mgr.task({ title: 'KPI evaluate me', workItemId: wi.id, assigneeId: id.worker, dueDate: day(5) });
  await worker.step(t, 'start');
  await worker.step(t, 'complete');

  const lp = await asUser(browser, USERS.kpiLead.email);
  await lp.goto(`/tasks/${t.reference}`);
  await lp.getByTestId('task-tab-evaluation').click();
  await lp.getByTestId('eval-open').click();
  const dlg = lp.getByRole('dialog');
  for (const c of ['accuracy', 'completeness', 'timeliness', 'professionalism', 'responsiveness']) await dlg.getByTestId(`score-${c}-4`).click();
  await expect(dlg.getByTestId('eval-average')).toContainText('4');
  await dlg.getByTestId('eval-note').fill('Clear and complete.');
  await dlg.getByTestId('eval-save').click();
  await expect(dlg).toBeHidden();
  await expect(lp.getByTestId('eval-avg')).toContainText('4');
  await noRawKeys(lp);

  const wp = await asUser(browser, USERS.kpiWorker.email);
  await wp.goto(`/tasks/${t.reference}`);
  await wp.getByTestId('task-tab-evaluation').click();
  await wp.getByTestId('eval-tab-self').click();
  await wp.getByTestId('self-open').click();
  const sd = wp.getByRole('dialog');
  for (const c of ['accuracy', 'completeness', 'timeliness', 'professionalism', 'responsiveness']) await sd.getByTestId(`score-${c}-5`).click();
  await sd.getByTestId('eval-save').click();
  await expect(sd).toBeHidden();
  await wp.getByTestId('eval-tab-evaluator').click();
  await expect(wp.getByTestId('eval-avg')).toContainText('4');

  // Removal asks for a reason.
  await lp.reload();
  await lp.getByTestId('task-tab-evaluation').click();
  await lp.getByTestId('eval-remove').click();
  await expect(lp.getByTestId('eval-remove-confirm')).toBeDisabled();
  await lp.getByTestId('eval-remove-reason').fill('Scored the wrong task.');
  await lp.getByTestId('eval-remove-confirm').click();
  await expect(lp.getByTestId('eval-avg')).toHaveCount(0);
  await expect(lp.getByTestId('eval-open')).toBeVisible();
});

test('worker runs the timer and adds time by hand', async ({ browser }) => {
  const id = ids();
  const wi = await item('KPI e2e time');
  const t = await mgr.task({ title: 'KPI time task', workItemId: wi.id, assigneeId: id.worker, dueDate: day(5), estimatedHours: 4 });

  const page = await asUser(browser, USERS.kpiWorker.email);
  await page.goto(`/tasks/${t.reference}`);
  await page.getByTestId('task-tab-time').click();
  await page.getByTestId('timer-start').click();
  const floating = page.getByTestId('floating-timer');
  await expect(floating).toBeVisible();
  await expect(floating).toContainText(t.reference);
  await floating.getByTestId('timer-stop').click();
  await expect(floating).toBeHidden();

  await page.getByTestId('time-add-toggle').click();
  await page.getByTestId('time-hours').fill('1.5');
  await page.getByTestId('time-save').click();
  await expect(page.getByTestId('time-entries')).toContainText('1 h 30 min');
  await expect(page.getByTestId('time-total')).toContainText('4');
  await noRawKeys(page);
});

test('own and team performance, dashboard and overview show the numbers', async ({ browser }) => {
  const page = await asUser(browser, USERS.kpiHelper.email);
  await page.goto('/performance');
  await expect(page.getByTestId('perf-rings')).toBeVisible();
  // Translations load per language: switching fetches Arabic and the page follows without raw keys.
  await page.getByRole('button', { name: 'العربية' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('heading', { name: 'أدائي' }).first()).toBeVisible();
  await noRawKeys(page);
  await page.getByRole('button', { name: 'English' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('perf-tab-team')).toHaveCount(0);
  await noRawKeys(page);
  await page.goto('/dashboard');
  await expect(page).not.toHaveURL(/\/dashboard/);

  const lp = await asUser(browser, USERS.kpiLead.email);
  await expect(lp.getByTestId('overview-kpis')).toBeVisible();
  await lp.goto('/performance/team');
  const row = lp.getByTestId('team-row').filter({ hasText: 'Doer' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(lp).toHaveURL(/\/performance\/[0-9a-f-]{36}/);
  await expect(lp.getByTestId('perf-cards')).toBeVisible();
  await expect(lp.getByTestId('perf-person-name')).toContainText('Doer');
  await noRawKeys(lp);
  await lp.goto('/dashboard');
  await expect(lp.getByTestId('dash-tiles')).toBeVisible();
  await expect(lp.getByTestId('dash-overdue')).toBeVisible();
  await noRawKeys(lp);
});

test('the work item tiles open the items they count', async ({ browser }) => {
  const close = async (title: string): Promise<Ref> => {
    const w = await item(title);
    const version = (await mgr.call<{ version: number }>('GET', `/api/work-items/${w.reference}`)).version;
    const r = await mgr.call<{ status: string }>('POST', `/api/work-items/${w.id}/close`, { outcome: 'Done.', exceptionReason: null, approverId: null, version });
    expect(r.status).toBe('closed');
    return w;
  };
  const active = await item('KPI tile active');
  const closed = await close('KPI tile closed');
  const old = await close('KPI tile closed long ago');
  psql(`UPDATE lawms.work_items SET closed_at_utc = now() - interval '400 days' WHERE id = '${old.id}'`);
  const cancelled = await item('KPI tile cancelled');
  const version = (await mgr.call<{ version: number }>('GET', `/api/work-items/${cancelled.reference}`)).version;
  await mgr.call('POST', `/api/work-items/${cancelled.id}/cancel`, { reason: 'Not needed.', version });

  const page = await asUser(browser, USERS.kpiLead.email);
  const rows = page.getByTestId('wi-row');
  const openTile = async (code: string): Promise<number> => {
    await page.goto('/dashboard');
    const tile = page.getByTestId(`tile-${code}`);
    const n = Number(await tile.locator('strong').textContent());
    await tile.click();
    await expect(page).toHaveURL(/\/work-items/);
    return n;
  };

  // The lead can open every item here, so the list is as long as the number on the tile.
  const activeCount = await openTile('active_items');
  await expect(rows.filter({ hasText: active.reference })).toBeVisible();
  await expect(rows).toHaveCount(activeCount);
  await expect(rows.filter({ hasText: closed.reference })).toHaveCount(0);

  const closedCount = await openTile('items_closed');
  await expect(rows.filter({ hasText: closed.reference })).toBeVisible();
  await expect(rows).toHaveCount(closedCount);
  await expect(rows.filter({ hasText: old.reference })).toHaveCount(0);
  await expect(rows.filter({ hasText: cancelled.reference })).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
});

test('the task tiles open the tasks they count', async ({ browser }) => {
  const id = ids();
  const wi = await item('KPI task tiles');
  const make = (title: string, body: Record<string, unknown> = {}) => mgr.task({ title, workItemId: wi.id, assigneeId: id.mgr, ...body });
  const finish = async (title: string): Promise<Ref> => {
    const t = await make(title);
    await mgr.step(t, 'start');
    await mgr.step(t, 'complete');
    return t;
  };
  const plain = await make('KPI tile open');
  const late = await make('KPI tile late', { startDate: day(-10), dueDate: day(-2) });
  const soon = await make('KPI tile due soon', { dueDate: day(3) });
  const free = await make('KPI tile nobody', { assigneeId: null });
  const done = await finish('KPI tile done');
  const old = await finish('KPI tile done long ago');
  psql(`UPDATE lawms.tasks SET completed_at_utc = now() - interval '400 days' WHERE id = '${old.id}'`);

  const page = await asUser(browser, USERS.kpiMgr.email);
  const rows = page.getByTestId('task-row');
  // The manager can open every task, so the list is as long as the number on the tile.
  const check = async (code: string, shown: Ref[], hidden: Ref[]): Promise<void> => {
    await page.goto('/dashboard');
    const tile = page.getByTestId(`tile-${code}`);
    const n = Number(await tile.locator('strong').textContent());
    await tile.click();
    await expect(page).toHaveURL(/\/tasks\?scope=all/);
    for (const t of shown) await expect(rows.filter({ hasText: t.reference })).toBeVisible();
    await expect(rows).toHaveCount(n);
    for (const t of hidden) await expect(rows.filter({ hasText: t.reference })).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  };
  await check('open_tasks', [plain, late, soon, free], [done, old]);
  await check('tasks_completed', [done], [plain, old]);
  await check('overdue_tasks', [late], [plain, soon, done]);
  await check('unassigned_tasks', [free], [plain, late, done]);
  await check('due_soon', [soon], [plain, late, done]);
});

test('manager changes the KPI settings and deletes a task keeping its KPI history', async ({ browser }) => {
  const id = ids();
  const t = await mgr.task({ title: 'KPI delete me', assigneeId: id.mgr, dueDate: day(1) });
  await mgr.step(t, 'start');
  await mgr.step(t, 'complete');
  await mgr.call('POST', `/api/tasks/${t.id}/archive`, { reason: 'Finished work.', version: await mgr.version(t.reference) });
  psql(`UPDATE lawms.tasks SET archived_at_utc = now() - interval '400 days' WHERE id = '${t.id}'`);

  const page = await asUser(browser, USERS.kpiMgr.email);
  await page.goto('/admin/configuration');
  await page.getByRole('tab', { name: 'Workload & KPIs' }).click();
  const capacity = page.getByTestId('ks-capacity');
  await expect(capacity).toHaveValue('20');
  await capacity.fill('25');
  await page.getByTestId('ks-save').click();
  await expect(page.getByTestId('ks-save')).toBeDisabled();
  await page.reload();
  await page.getByRole('tab', { name: 'Workload & KPIs' }).click();
  await expect(page.getByTestId('ks-capacity')).toHaveValue('25');
  await page.getByTestId('ks-capacity').fill('20');
  await page.getByTestId('ks-save').click();
  await expect(page.getByTestId('ks-save')).toBeDisabled();
  await noRawKeys(page);

  await page.goto(`/tasks/${t.reference}`);
  await page.getByTestId('action-more').click();
  await page.getByTestId('action-delete').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByTestId('kpi-history')).toBeVisible();
  await expect(dlg.getByTestId('kpi-history-keep').locator('input')).toBeChecked();
  await dlg.locator('textarea').fill('Test data no longer needed.');
  await dlg.locator('input[autocomplete="off"]').fill(t.reference);
  await dlg.locator('input[type="password"]').fill(PASSWORD);
  await dlg.getByRole('button', { name: 'Delete' }).click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => psql(`SELECT kpi_history FROM lawms.deleted_records WHERE reference = '${t.reference}'`)).toBe('keep');
  expect(Number(psql(`SELECT count(*) FROM lawms.kpi_facts WHERE record_id = '${t.id}'`))).toBeGreaterThan(0);
});
