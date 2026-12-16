/**
 * Screenshots of the feature 08 screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone, one language at a time (the per-account sign-in limit):
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/kpi-screens.spec.ts -g "screens ar", wait a minute, then -g "screens en".
 * Test data is made through the API (as the test users), in the language of the run; finished-task KPI records are then
 * spread over the last months in the test database so the trend charts have a shape.
 */
import { APIRequestContext, Browser, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

const out = process.env['E2E_SCREENS'];
const API = process.env['E2E_API'] ?? 'http://localhost:5180';
test.skip(!out, 'set E2E_SCREENS to take screenshots');

const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

type Ref = { id: string; reference: string };

const TEXT = {
  ar: {
    items: ['مراجعة عقد التوريد مع المورد', 'قضية العامل رقم ١٢', 'رأي قانوني في لائحة المشتريات'],
    tasks: ['مراجعة بند الغرامات', 'صياغة خطاب للمورد', 'تدقيق مسودة عقد الإيجار', 'تحضير ملف الجلسة', 'جمع مستندات العلامة', 'تحديث سجل الصلاحيات',
      'الرد على مراسلة الوزارة', 'تلخيص الحكم الابتدائي', 'مراجعة ملحق العقد', 'إعداد مذكرة الدفاع'],
    excuse: 'تأخر رد الجهة الحكومية على الطلب.', note: 'عمل واضح ومكتمل.', time: 'قراءة الملف',
  },
  en: {
    items: ['Supply contract review with the supplier', 'Employee case no. 12', 'Legal opinion on the purchasing rules'],
    tasks: ['Review the penalty clause', 'Draft a letter to the supplier', 'Audit the lease draft', 'Prepare the hearing file', 'Collect the trademark documents',
      'Update the access register', 'Reply to the ministry letter', 'Summarise the first ruling', 'Review the contract annex', 'Prepare the defence memo'],
    excuse: 'The government office answered late.', note: 'Clear and complete work.', time: 'Reading the file',
  },
} as const;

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

  async step(t: Ref, route: string): Promise<void> {
    const version = (await this.call<{ version: number }>('GET', `/api/tasks/${t.reference}`)).version;
    await this.call('POST', `/api/tasks/${t.id}/${route}`, { reason: null, actualHours: null, version });
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

const SCORES = (n: number) => ({ accuracy: n, completeness: n, timeliness: Math.max(1, n - 1), professionalism: 5, responsiveness: n });

async function makeData(lang: 'ar' | 'en'): Promise<{ timerTask: Ref; lateTask: Ref; doneTask: Ref; deleteTask: Ref; worker: string }> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.kpi_facts, lawms.task_evaluations, lawms.task_delay_excuses, lawms.task_time_entries, lawms.kpi_person_capacity, lawms.kpi_targets,'
    + ' lawms.tasks, lawms.task_series, lawms.task_counters, lawms.work_items, lawms.work_item_people, lawms.work_item_counters, lawms.deleted_records,'
    + ' lawms.routings, lawms.pending_actions, lawms.notifications CASCADE');
  const people = [USERS.kpiMgr, USERS.kpiLead, USERS.kpiWorker, USERS.kpiHelper, USERS.tkWorker, USERS.tkLead];
  const ids = people.map((p) => userId(p.email));
  const clients = await Promise.all(people.map((p) => Client.signIn(p.email)));
  const mgr = clients[0];
  const categories = ['e2e_contract', 'e2e_case', 'e2e_opinion'];
  const items: Ref[] = [];
  for (let i = 0; i < 3; i++) {
    items.push(await mgr.call<Ref>('POST', '/api/work-items', {
      title: t.items[i], description: null, categoryId: lookup('work_item_categories', categories[i]), ownerId: ids[0], memberIds: ids.slice(1),
      viewerIds: [], priority: i === 1 ? 'high' : 'medium', confidentiality: 'internal', startDate: day(-120), dueDate: day(60),
    }));
  }
  const types = [lookup('task_types', 'e2e_review'), lookup('task_types', 'e2e_drafting')];
  const complexities = ['simple', 'moderate', 'complex'];
  /** Per person: [open, done on time, done late, open overdue] counts — different shapes for the heatmap and workload. */
  const plan = [[2, 4, 1, 0], [3, 5, 1, 1], [5, 3, 2, 1], [1, 2, 0, 0], [4, 3, 3, 2], [2, 6, 0, 0]];
  let n = 0;
  const made: { ref: Ref; who: number; kind: 'open' | 'ontime' | 'late' | 'overdue' }[] = [];
  for (let p = 0; p < people.length; p++) {
    const kinds = [...Array(plan[p][0]).fill('open'), ...Array(plan[p][1]).fill('ontime'), ...Array(plan[p][2]).fill('late'), ...Array(plan[p][3]).fill('overdue')];
    for (const kind of kinds) {
      const past = kind === 'late' || kind === 'overdue';
      const ref = await mgr.call<Ref>('POST', '/api/tasks', {
        title: t.tasks[n % t.tasks.length], description: null, typeId: types[n % 2], workItemId: items[n % 3].id, parentId: null, assigneeId: ids[p],
        requiresReview: false, reviewerId: null, participantIds: null, priority: ['medium', 'high', 'low', 'urgent'][n % 4], complexity: complexities[(n + p) % 3],
        startDate: day(-40), dueDate: past ? day(-3 - (n % 5)) : day(2 + (n % 12)), estimatedHours: 2 + (n % 4) * 2, checklist: null, recurrence: null,
        keepHiddenUntilStart: false, confirmAddToWorkItem: true,
      });
      n++;
      made.push({ ref, who: p, kind });
      if (kind !== 'overdue') await clients[p].step(ref, 'start');
      if (kind === 'ontime' || kind === 'late') await clients[p].step(ref, 'complete');
    }
  }
  const done = made.filter((m) => m.kind === 'ontime' || m.kind === 'late');
  for (let i = 0; i < done.length; i += 2) {
    const m = done[i];
    if (m.who === 0) continue;
    await mgr.call('PUT', `/api/tasks/${m.ref.id}/evaluation`, { ...SCORES(3 + (i % 3)), note: i === 0 ? t.note : null });
  }
  const worker = 2;
  for (const m of made.filter((x) => x.who === worker)) {
    await clients[worker].call('POST', `/api/tasks/${m.ref.id}/time-entries`, { workDate: day(-1), minutes: 45 + (m.ref.reference.length % 4) * 30, note: t.time });
  }
  const lateTask = made.find((m) => m.who === worker && m.kind === 'late')!.ref;
  await clients[worker].call('POST', `/api/tasks/${lateTask.id}/delay-excuse`, { reasonKind: 'authority_schedule', reason: t.excuse });
  const doneTask = made.find((m) => m.who === worker && m.kind === 'ontime')!.ref;
  const timerTask = made.find((m) => m.who === 0 && m.kind === 'open')!.ref;
  // A finished standalone task of the manager, archived long ago, for the delete dialog (KPI history choice).
  const del = await mgr.call<Ref>('POST', '/api/tasks', {
    title: t.tasks[5], description: null, typeId: types[0], workItemId: null, parentId: null, assigneeId: ids[0], requiresReview: false, reviewerId: null,
    participantIds: null, priority: 'low', complexity: 'simple', startDate: null, dueDate: day(1), estimatedHours: null, checklist: null, recurrence: null,
    keepHiddenUntilStart: false, confirmAddToWorkItem: false,
  });
  await mgr.step(del, 'start');
  await mgr.step(del, 'complete');
  const version = (await mgr.call<{ version: number }>('GET', `/api/tasks/${del.reference}`)).version;
  await mgr.call('POST', `/api/tasks/${del.id}/archive`, { reason: t.note, version });
  psql(`UPDATE lawms.tasks SET archived_at_utc = now() - interval '400 days' WHERE id = '${del.id}'`);
  // Spread the finished records over the last six months (test data only), so the trends have a shape.
  psql(`WITH f AS (SELECT id, row_number() OVER (ORDER BY id) % 4 AS m FROM lawms.kpi_facts WHERE kind <> 'task_assigned')
    UPDATE lawms.kpi_facts k SET occurred_at_utc = k.occurred_at_utc - (f.m * 25) * interval '1 day', occurred_on = k.occurred_on - (f.m * 25)::int FROM f WHERE k.id = f.id`);
  for (const c of clients) await c.dispose();
  return { timerTask, lateTask, doneTask, deleteTask: del, worker: ids[worker] };
}

async function open(browser: Browser, lang: string, email: string, viewport: { width: number; height: number }, mobile = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem('lawms.lang', l), lang);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('user-menu').or(page.getByTestId('nav-more')).first()).toBeVisible();
  return page;
}

for (const lang of ['ar', 'en'] as const) {
  test(`kpi screens ${lang}`, async ({ browser }) => {
    test.setTimeout(400_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'kpi.%' OR email LIKE 'tk.%'`);
    const data = await makeData(lang);
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(800);
      await expect(page.locator('body')).not.toContainText(/\b(kpi|workload|performance|dashboard|evaluation|excuse|time)\.[a-z]+[A-Za-z.]*\b|errors\.Kpi/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };

    const page = await open(browser, lang, USERS.kpiMgr.email, { width: 1440, height: 900 });
    await expect(page.getByTestId('overview-kpis')).toBeVisible();
    await shot(page, 'desktop-01-overview');
    await page.goto('/dashboard');
    await expect(page.getByTestId('dash-tiles')).toBeVisible();
    await shot(page, 'desktop-02-dashboard', true);
    await page.getByTestId('dash-tab-categories').click();
    await page.waitForTimeout(500);
    await shot(page, 'desktop-03-dashboard-categories');
    await page.goto('/workload');
    await expect(page.getByTestId('workload-row').first()).toBeVisible();
    await shot(page, 'desktop-04-workload');
    await page.getByTestId('workload-row').filter({ hasText: lang === 'ar' ? USERS.kpiWorker.ar[1] : USERS.kpiWorker.en[1] }).click();
    const panel = page.getByTestId('side-panel');
    await expect(panel.getByTestId('pw-points')).toBeVisible();
    await shot(page, 'desktop-05-person-panel');
    await panel.getByTestId('pw-capacity').click();
    await shot(page, 'desktop-06-capacity');
    await panel.getByTestId('pw-redistribute').click();
    await expect(panel.getByTestId('redistribute-row').first()).toBeVisible();
    await panel.getByTestId('redistribute-pick-0').click();
    await expect(page.getByTestId('candidate-option').first()).toBeVisible();
    await shot(page, 'desktop-07-redistribute-pick');
    await page.keyboard.press('Escape');
    await shot(page, 'desktop-08-redistribute');
    await page.goto('/workload');
    await page.getByTestId('wl-tab-forecast').click();
    await expect(page.getByTestId('forecast-table')).toBeVisible();
    await shot(page, 'desktop-09-forecast');
    await page.goto('/performance');
    await expect(page.getByTestId('perf-rings')).toBeVisible();
    await shot(page, 'desktop-10-my-performance', true);
    await page.goto('/performance/team');
    await expect(page.getByTestId('team-row').first()).toBeVisible();
    await shot(page, 'desktop-11-team');
    await page.getByTestId('kpi-export').first().click();
    await shot(page, 'desktop-12-export-menu');
    await page.keyboard.press('Escape');
    await page.getByTestId('perf-tab-routings').click();
    await page.waitForTimeout(500);
    await shot(page, 'desktop-13-team-routings');
    await page.goto(`/performance/${data.worker}`);
    await expect(page.getByTestId('perf-cards')).toBeVisible();
    await shot(page, 'desktop-14-person', true);
    await page.goto(`/tasks/${data.lateTask.reference}`);
    await expect(page.getByTestId('excuse-box')).toBeVisible();
    await shot(page, 'desktop-15-excuse-decide');
    await page.goto(`/tasks/${data.doneTask.reference}`);
    await page.getByTestId('task-tab-evaluation').click();
    await page.getByTestId('eval-open').click();
    const dlg = page.getByRole('dialog');
    for (const c of ['accuracy', 'completeness', 'timeliness', 'professionalism', 'responsiveness']) await dlg.getByTestId(`score-${c}-${c === 'timeliness' ? 4 : 5}`).click();
    await shot(page, 'desktop-16-evaluation-dialog');
    await dlg.getByTestId('eval-save').click();
    await expect(dlg).toBeHidden();
    await shot(page, 'desktop-17-evaluation');
    await page.getByTestId('task-tab-time').click();
    await shot(page, 'desktop-18-time-others');
    await page.goto(`/tasks/${data.timerTask.reference}`);
    await page.getByTestId('task-tab-time').click();
    await page.getByTestId('timer-start').click();
    await expect(page.getByTestId('floating-timer')).toBeVisible();
    await page.getByTestId('time-add-toggle').click();
    await shot(page, 'desktop-19-timer');
    await page.getByTestId('floating-timer').getByTestId('timer-stop').click();
    await expect(page.getByTestId('floating-timer')).toBeHidden();
    await page.goto(`/tasks/${data.deleteTask.reference}`);
    await page.getByTestId('action-more').click();
    await page.getByTestId('action-delete').click();
    await expect(page.getByRole('dialog').getByTestId('kpi-history')).toBeVisible();
    await shot(page, 'desktop-20-delete-kpi-history');
    await page.keyboard.press('Escape');
    await page.goto('/admin/configuration');
    await page.getByRole('tab').last().click();
    await expect(page.getByTestId('kpi-settings')).toBeVisible();
    await shot(page, 'desktop-21-settings', true);
    await page.context().close();

    const fold = await open(browser, lang, USERS.kpiMgr.email, { width: 884, height: 1104 });
    await fold.goto('/dashboard');
    await expect(fold.getByTestId('dash-tiles')).toBeVisible();
    await shot(fold, 'fold-1-dashboard');
    await fold.goto('/performance/team');
    await expect(fold.getByTestId('team-row').first()).toBeVisible();
    await shot(fold, 'fold-2-team');
    await fold.goto('/workload');
    await fold.getByTestId('workload-row').first().click();
    await expect(fold.getByTestId('side-panel').getByTestId('pw-points')).toBeVisible();
    await shot(fold, 'fold-3-person-panel');
    await fold.context().close();

    const phone = await open(browser, lang, USERS.kpiMgr.email, { width: 390, height: 844 }, true);
    await phone.goto('/dashboard');
    await expect(phone.getByTestId('dash-tiles')).toBeVisible();
    await shot(phone, 'phone-1-dashboard');
    await phone.goto('/performance');
    await expect(phone.getByTestId('perf-rings')).toBeVisible();
    await shot(phone, 'phone-2-my-performance');
    await phone.goto('/workload');
    await expect(phone.getByTestId('workload-row').first()).toBeVisible();
    await shot(phone, 'phone-3-workload');
    await phone.getByTestId('workload-row').first().click();
    await expect(phone.getByTestId('side-panel').getByTestId('pw-points')).toBeVisible();
    await shot(phone, 'phone-4-person-sheet');
    await phone.goto(`/tasks/${data.doneTask.reference}`);
    await phone.getByTestId('task-tab-evaluation').click();
    await shot(phone, 'phone-5-evaluation');
    await phone.context().close();
  });
}
