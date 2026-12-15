/**
 * Screenshots of the feature 06 screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone:
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/task-screens.spec.ts
 * Test data is made through the API (as the test users), in the language of the run.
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
/** The API's "today" (Asia/Riyadh by default), plus days. */
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

const TEXT = {
  ar: {
    item: 'مراجعة عقد التوريد مع المورد', item2: 'رأي قانوني في لائحة المشتريات',
    a: 'مراجعة بند الغرامات في عقد التوريد', b: 'طلب نسخة معدّلة من المورد', c: 'تدقيق مسودة عقد الإيجار', d: 'تحديث سجل الصلاحيات',
    e: 'جمع مستندات تسجيل العلامة', f: 'تقرير المتابعة الأسبوعي', g: 'تحضير ملف الجلسة',
    desc: '## المطلوب\n\nمراجعة **بند الغرامات** ومقارنته بالسياسة المعتمدة.\n\n- التأكد من سقف الغرامة\n- اقتراح صياغة بديلة\n',
    lines: ['قراءة البند ١٢', 'مقارنة بالسياسة', 'كتابة الملاحظات'], hold: 'بانتظار رد المورد.', note: 'جاهزة للمراجعة.',
    meeting: 'اجتماع مع محامي المورد', legal: 'آخر موعد لتقديم الاستئناف', follow: 'متابعة رد الوزارة', source: 'إشعار المحكمة المؤرخ ٢ ديسمبر',
    update: 'أُرسلت الملاحظات الأولى إلى المورد.', comment: 'أضفت مقترح الصياغة في الملف المرفق.',
  },
  en: {
    item: 'Supply contract review with the supplier', item2: 'Legal opinion on the purchasing rules',
    a: 'Review the penalty clause in the supply contract', b: 'Ask the supplier for a revised copy', c: 'Audit the lease draft', d: 'Update the access register',
    e: 'Collect the trademark filing documents', f: 'Weekly follow-up report', g: 'Prepare the hearing file',
    desc: '## What is needed\n\nReview the **penalty clause** against the approved policy.\n\n- Check the penalty cap\n- Suggest other wording\n',
    lines: ['Read clause 12', 'Compare with the policy', 'Write the notes'], hold: 'Waiting for the supplier to answer.', note: 'Ready for review.',
    meeting: 'Call with the supplier\'s lawyer', legal: 'Appeal filing deadline', follow: 'Follow up the ministry reply', source: 'Court notice dated 2 December',
    update: 'First notes sent to the supplier.', comment: 'I added the suggested wording in the attached file.',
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

  async task(body: Record<string, unknown>): Promise<{ id: string; reference: string }> {
    return this.call('POST', '/api/tasks', {
      description: null, workItemId: null, parentId: null, assigneeId: null, requiresReview: false, reviewerId: null, participantIds: null, priority: 'medium',
      complexity: 'moderate', startDate: null, dueDate: null, estimatedHours: null, checklist: null, recurrence: null, keepHiddenUntilStart: false,
      confirmAddToWorkItem: true, ...body,
    });
  }

  async version(reference: string): Promise<number> { return (await this.call<{ version: number }>('GET', `/api/tasks/${reference}`)).version; }

  async step(t: { id: string; reference: string }, route: string, body: Record<string, unknown> = {}): Promise<void> {
    await this.call('POST', `/api/tasks/${t.id}/${route}`, { reason: null, actualHours: null, ...body, version: await this.version(t.reference) });
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

async function makeData(lang: 'ar' | 'en'): Promise<Record<string, { id: string; reference: string }>> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.tasks, lawms.task_series, lawms.task_counters, lawms.calendar_events, lawms.work_items, lawms.work_item_counters, lawms.pending_actions, lawms.notifications CASCADE');
  const id = { shots: userId(USERS.tkShots.email), worker: userId(USERS.tkWorker.email), lead: userId(USERS.tkLead.email), reviewer: userId(USERS.tkReviewer.email) };
  const [review, drafting] = [lookup('task_types', 'e2e_review'), lookup('task_types', 'e2e_drafting')];
  const shots = await Client.signIn(USERS.tkShots.email);
  const worker = await Client.signIn(USERS.tkWorker.email);
  const lead = await Client.signIn(USERS.tkLead.email);

  const item = await shots.call<{ id: string; reference: string }>('POST', '/api/work-items', {
    title: t.item, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: id.shots, memberIds: [id.worker, id.lead, id.reviewer],
    viewerIds: [], priority: 'high', confidentiality: 'internal', startDate: day(-10), dueDate: day(20),
  });
  const item2 = await shots.call<{ id: string; reference: string }>('POST', '/api/work-items', {
    title: t.item2, description: null, categoryId: lookup('work_item_categories', 'e2e_opinion'), ownerId: id.shots, memberIds: [id.worker],
    viewerIds: [], priority: 'medium', confidentiality: 'internal', startDate: day(-3), dueDate: day(9),
  });

  const a = await shots.task({ title: t.a, description: t.desc, typeId: review, workItemId: item.id, assigneeId: id.shots, priority: 'high', startDate: day(-4), dueDate: day(0),
    estimatedHours: 6, checklist: t.lines, participantIds: [id.worker] });
  await shots.step(a, 'start');
  const ad = await shots.call<{ checklist: { id: string }[] }>('GET', `/api/tasks/${a.reference}`);
  await shots.call('PUT', `/api/tasks/${a.id}/checklist/${ad.checklist[0].id}`, { text: null, done: true });
  await shots.call('POST', `/api/tasks/${a.id}/updates`, { kind: 'update', body: t.update });
  await shots.call('POST', `/api/tasks/${a.id}/comments`, { body: t.comment, mentionedUserIds: [] });
  await shots.task({ title: t.g, typeId: drafting, workItemId: item.id, assigneeId: id.shots, parentId: a.id, dueDate: day(2) });

  const b = await shots.task({ title: t.b, typeId: drafting, workItemId: item.id, assigneeId: id.worker, priority: 'urgent', startDate: day(-6), dueDate: day(-1) });
  const c = await shots.task({ title: t.c, typeId: review, workItemId: item.id, assigneeId: id.worker, requiresReview: true, reviewerId: id.shots, dueDate: day(2),
    checklist: t.lines.slice(0, 2) });
  await worker.step(c, 'start');
  const cd = await worker.call<{ checklist: { id: string }[] }>('GET', `/api/tasks/${c.reference}`);
  for (const line of cd.checklist) await worker.call('PUT', `/api/tasks/${c.id}/checklist/${line.id}`, { text: null, done: true });
  await worker.call('POST', `/api/tasks/${c.id}/submit-review`, { reviewerId: null, note: t.note, version: await worker.version(c.reference), confirmAddToWorkItem: false });
  const d = await shots.task({ title: t.d, typeId: drafting, assigneeId: id.shots, priority: 'low', startDate: day(-8), dueDate: day(-3) });
  await shots.step(d, 'start');
  await shots.step(d, 'complete');
  const e = await shots.task({ title: t.e, typeId: drafting, workItemId: item2.id, assigneeId: id.shots, priority: 'low', dueDate: day(6) });
  await shots.step(e, 'hold', { reason: t.hold });
  await shots.task({ title: t.f, typeId: drafting, assigneeId: id.shots, dueDate: day(4),
    recurrence: { frequency: 'weekly', dayValue: new Date(`${day(4)}T00:00:00Z`).getUTCDay(), endsOn: null } });
  await shots.task({ title: t.f + ' ·', typeId: review, workItemId: item2.id, assigneeId: id.worker, startDate: day(3), dueDate: day(8), keepHiddenUntilStart: true });

  await shots.call('POST', '/api/calendar/events', { type: 'meeting', title: t.meeting, date: day(1), start: '10:00:00', end: '11:30:00', workItemId: item.id,
    inviteeIds: [id.worker], locationNote: null, sourceNote: null, verifierId: null, recurrence: null, confirmAddToWorkItem: true });
  await shots.call('POST', '/api/calendar/events', { type: 'follow_up', title: t.follow, date: day(2), start: null, end: null, workItemId: null,
    inviteeIds: [], locationNote: null, sourceNote: null, verifierId: null, recurrence: null, confirmAddToWorkItem: false });
  const legal = await lead.call<{ id: string }>('POST', '/api/calendar/events', { type: 'legal_date', title: t.legal, date: day(5), start: null, end: null, workItemId: item.id,
    inviteeIds: [], locationNote: null, sourceNote: t.source, verifierId: id.shots, recurrence: null, confirmAddToWorkItem: true });
  await shots.dispose();
  await worker.dispose();
  await lead.dispose();
  return { item, a, b, c, d, e, legal: { id: legal.id, reference: '' } };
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
  await page.goto('/overview');
  await expect(page.getByTestId('user-menu').or(page.getByTestId('nav-more')).first()).toBeVisible();
  return page;
}

for (const lang of ['ar', 'en'] as const) {
  test(`task screens ${lang}`, async ({ browser }) => {
    test.setTimeout(300_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'tk.%'`);
    const data = await makeData(lang);
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(700);
      await expect(page.locator('body')).not.toContainText(/\btasks\.[a-z]|\bcalendar\.[a-z]|errors\.(Task|Calendar)/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };
    const desktop = { width: 1440, height: 900 };
    const ref = (k: string) => data[k].reference;

    const page = await open(browser, lang, USERS.tkShots.email, desktop);
    await page.goto('/tasks');
    await expect(page.getByTestId('task-row').first()).toBeVisible();
    await shot(page, 'desktop-01-list');
    await page.getByTestId('task-row').filter({ hasText: ref('a') }).locator('a').first().click();
    await expect(page.getByTestId('side-panel').getByTestId('task-heading')).toBeVisible();
    await shot(page, 'desktop-02-panel');
    await page.goto(`/tasks/${ref('a')}`);
    await expect(page.getByTestId('task-heading')).toBeVisible();
    await shot(page, 'desktop-03-page-details');
    await page.goto(`/tasks/${ref('a')}?tab=checklist`);
    await shot(page, 'desktop-04-page-checklist');
    await page.goto(`/tasks/${ref('c')}`);
    await expect(page.getByTestId('review-bar')).toBeVisible();
    await shot(page, 'desktop-05-review-bar');
    await page.goto('/tasks?new=1');
    const panel = page.getByTestId('side-panel');
    await panel.getByTestId('task-title').fill(TEXT[lang].g);
    await panel.getByTestId('md-input').fill(TEXT[lang].desc);
    await shot(page, 'desktop-06-create');
    await panel.getByTestId('md-preview').click();
    await shot(page, 'desktop-07-create-preview');
    await page.goto('/tasks/board?scope=all');
    await expect(page.getByTestId('board').getByTestId(`card-${ref('a')}`)).toBeVisible();
    await shot(page, 'desktop-08-board');
    await page.goto('/calendar?scope=everyone');
    await expect(page.getByTestId('cal-month')).toBeVisible();
    await shot(page, 'desktop-09-month');
    await page.goto('/calendar?view=week&scope=everyone');
    await expect(page.getByTestId('cal-week')).toBeVisible();
    await shot(page, 'desktop-10-week-grid');
    await page.goto('/calendar?view=agenda&scope=everyone');
    await expect(page.getByTestId('cal-agenda')).toBeVisible();
    await shot(page, 'desktop-11-week-agenda');
    await page.goto(`/calendar?date=${day(5)}&event=${data['legal'].id}`);
    await expect(page.getByTestId('side-panel').getByTestId('event-verify')).toBeVisible();
    await shot(page, 'desktop-12-event-verify-bar');
    await page.getByTestId('side-panel').getByTestId('event-verify').click();
    await expect(page.getByTestId('verify-source')).toBeVisible();
    await shot(page, 'desktop-13-verify-dialog');
    await page.keyboard.press('Escape');
    await page.goto('/calendar');
    await page.getByTestId('new-event').click();
    await page.getByTestId('side-panel').getByTestId('event-title').fill(TEXT[lang].legal);
    await page.getByTestId('side-panel').getByTestId('event-type').click();
    await page.getByRole('option').nth(2).click();
    await shot(page, 'desktop-14-event-form-legal');
    await page.keyboard.press('Escape');
    await page.goto(`/work-items/${ref('item')}?tab=tasks`);
    await expect(page.getByTestId('wi-task-row').first()).toBeVisible();
    await shot(page, 'desktop-15-work-item-tasks');
    await page.context().close();

    // Foldable / tablet (A): the task in the floating card.
    const fold = await open(browser, lang, USERS.tkShots.email, { width: 884, height: 1104 });
    await fold.goto('/tasks');
    await fold.getByTestId('task-row').filter({ hasText: ref('a') }).locator('a').first().click();
    await expect(fold.getByTestId('side-panel').getByTestId('task-heading')).toBeVisible();
    await shot(fold, 'fold-1-panel');
    await fold.goto('/tasks/board?scope=all');
    await shot(fold, 'fold-2-board');
    await fold.context().close();

    // Phone (A): grouped cards, views switch, board columns, agenda.
    const phone = await open(browser, lang, USERS.tkShots.email, { width: 390, height: 844 }, true);
    await phone.goto('/tasks');
    await expect(phone.getByTestId('task-row').first()).toBeVisible();
    await shot(phone, 'phone-1-list');
    await phone.getByTestId('task-row').filter({ hasText: ref('a') }).click();
    await expect(phone.getByTestId('side-panel').getByTestId('task-heading')).toBeVisible();
    await shot(phone, 'phone-2-sheet');
    await phone.goto('/tasks/board?scope=all');
    await shot(phone, 'phone-3-board');
    await phone.goto('/calendar?scope=everyone');
    await expect(phone.getByTestId('cal-agenda')).toBeVisible();
    await shot(phone, 'phone-4-agenda');
    await phone.goto('/calendar?view=month&scope=everyone');
    await shot(phone, 'phone-5-month');
    await phone.goto('/tasks/new');
    await expect(phone.getByTestId('task-title')).toBeVisible();
    await shot(phone, 'phone-6-create');
    await phone.context().close();
  });
}
