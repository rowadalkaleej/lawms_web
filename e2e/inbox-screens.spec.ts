/**
 * Screenshots of the feature 07 screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone:
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/inbox-screens.spec.ts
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
    item: 'مراجعة عقد إيجار المقر الرئيسي', item2: 'تسوية نزاع المورد', task: 'صياغة الرد على خطاب الوزارة',
    i1: 'يرجى مراجعة البند السابع وإبداء الملاحظات قبل الخميس.', i2: 'نحتاج رأيك المكتوب في مدة الإشعار.', i3: 'للاطلاع على محضر الاجتماع الأخير.',
    i4: 'لننسق موعد الاجتماع مع المالك.', i5: 'يرجى تجهيز المستندات المطلوبة للتسوية.', resp: 'راجعت البند، لا ملاحظات جوهرية.', ret: 'لست مسؤولًا عن هذا الملف.',
    del: 'تابع هذه المهمة أثناء إجازتي.',
  },
  en: {
    item: 'Head office lease review', item2: 'Supplier dispute settlement', task: 'Draft the reply to the ministry letter',
    i1: 'Please review clause 7 and send your notes before Thursday.', i2: 'We need your written view on the notice period.', i3: 'For your information: minutes of the last meeting.',
    i4: 'Let us agree a meeting date with the landlord.', i5: 'Please prepare the documents needed for the settlement.', resp: 'Clause reviewed, no major notes.', ret: 'I am not responsible for this file.',
    del: 'Follow this task while I am on leave.',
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

type Ref = { id: string; reference: string };
const send = (c: Client, kind: string, subjectId: string, purpose: string, to: string[], text: string | null, due: string | null = null, priority = 'medium') =>
  c.call<{ routings: { id: string; reference: string }[] }>('POST', '/api/routings', {
    subjectKind: kind, subjectId, purpose, recipientIds: to, instructions: text, priority, dueDate: due, requiresAck: null, addAsMembers: true,
  });

async function makeData(lang: 'ar' | 'en'): Promise<Record<string, Ref>> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.routings, lawms.routing_sends, lawms.routing_counters, lawms.tasks, lawms.task_counters, lawms.work_items, lawms.work_item_counters, lawms.pending_actions, lawms.notifications CASCADE');
  const id = { mgr: userId(USERS.inboxMgr.email), a: userId(USERS.inboxA.email), b: userId(USERS.inboxB.email), c: userId(USERS.inboxC.email) };
  const mgr = await Client.signIn(USERS.inboxMgr.email);
  const a = await Client.signIn(USERS.inboxA.email);
  const b = await Client.signIn(USERS.inboxB.email);
  const c = await Client.signIn(USERS.inboxC.email);
  const item = await a.call<Ref>('POST', '/api/work-items', {
    title: t.item, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: id.a, memberIds: [id.b, id.c, id.mgr],
    viewerIds: [], priority: 'high', confidentiality: 'internal', startDate: day(-10), dueDate: day(20),
  });
  const item2 = await mgr.call<Ref>('POST', '/api/work-items', {
    title: t.item2, description: null, categoryId: lookup('work_item_categories', 'e2e_case'), ownerId: id.mgr, memberIds: [id.b, id.c],
    viewerIds: [], priority: 'urgent', confidentiality: 'confidential', startDate: day(-5), dueDate: day(15),
  });
  const r1 = (await send(a, 'work_item', item.id, 'action', [id.mgr], t.i1, day(2), 'high')).routings[0];
  const r2 = (await send(b, 'work_item', item.id, 'response', [id.mgr], t.i2, day(1))).routings[0];
  psql(`UPDATE lawms.routings SET due_date = '${day(-1)}' WHERE id = '${r2.id}'`);
  await send(a, 'work_item', item.id, 'information', [id.mgr], t.i3);
  await send(c, 'work_item', item.id, 'coordination', [id.mgr], t.i4, day(4));
  const out = await send(mgr, 'work_item', item2.id, 'action', [id.b, id.c], t.i5, day(3), 'urgent');
  const [ob, oc] = out.routings;
  const ver = async (cl: Client, ref: string) => (await cl.call<{ version: number }>('GET', `/api/routings/${ref}`)).version;
  await b.call('POST', `/api/routings/${ob.id}/acknowledge`, { version: await ver(b, ob.reference) });
  await b.call('POST', `/api/routings/${ob.id}/complete`, { version: await ver(b, ob.reference), response: t.resp });
  await c.call('POST', `/api/routings/${oc.id}/return`, { version: await ver(c, oc.reference), reason: t.ret });
  const task = await mgr.call<Ref>('POST', '/api/tasks', {
    title: t.task, description: null, typeId: lookup('task_types', 'e2e_drafting'), workItemId: item2.id, parentId: null, assigneeId: id.mgr, requiresReview: false,
    reviewerId: null, participantIds: null, priority: 'high', complexity: 'moderate', startDate: null, dueDate: day(5), estimatedHours: null, checklist: null,
    recurrence: null, keepHiddenUntilStart: false, confirmAddToWorkItem: true,
  });
  await send(mgr, 'task', task.id, 'delegation', [id.c], t.del, day(5));
  for (const cl of [mgr, a, b, c]) await cl.dispose();
  return { item, item2, r1, r2, task };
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
  test(`inbox screens ${lang}`, async ({ browser }) => {
    test.setTimeout(300_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'inbox.%'`);
    const data = await makeData(lang);
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(700);
      await expect(page.locator('body')).not.toContainText(/\binbox\.[a-z]|errors\.Routing/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };
    const ref = (k: string) => data[k].reference;

    const page = await open(browser, lang, USERS.inboxMgr.email, { width: 1440, height: 900 });
    await page.goto('/inbox?tab=pending');
    await expect(page.getByTestId('inbox-row').first()).toBeVisible();
    await shot(page, 'desktop-01-pending');
    await page.getByTestId('inbox-row').filter({ hasText: ref('r1') }).getByTestId('inbox-row-link').click();
    await expect(page.getByTestId('side-panel').getByTestId('rt-heading')).toBeVisible();
    await shot(page, 'desktop-02-panel');
    await page.goto(`/inbox/${ref('r1')}`);
    await expect(page.getByTestId('rt-heading')).toBeVisible();
    await shot(page, 'desktop-03-page');
    await page.goto('/inbox?tab=sent');
    await expect(page.getByTestId('sent-row').first()).toBeVisible();
    await shot(page, 'desktop-04-sent');
    await page.goto('/inbox?tab=information');
    await expect(page.getByTestId('inbox-row').first()).toBeVisible();
    await shot(page, 'desktop-05-information');
    await page.goto(`/work-items/${ref('item2')}`);
    await page.getByTestId('route-record').first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByTestId('purpose-action').click();
    for (const who of [USERS.inboxB.en[1], USERS.inboxOut.en[1]]) {
      const input = dlg.getByTestId('rt-recipients');
      await input.click();
      await input.fill(lang === 'ar' ? (who === USERS.inboxB.en[1] ? USERS.inboxB.ar[1] : USERS.inboxOut.ar[1]) : who);
      await page.getByTestId('person-option').first().click();
    }
    await expect(dlg.getByTestId('picked-state')).toHaveCount(2);
    await dlg.getByTestId('rt-instructions').fill(TEXT[lang].i5);
    await shot(page, 'desktop-06-send-dialog');
    await page.keyboard.press('Escape');
    await page.goto(`/work-items/${ref('item')}?tab=routings`);
    await expect(page.getByTestId('history-row').first()).toBeVisible();
    await shot(page, 'desktop-07-item-routings');
    await page.goto(`/tasks/${ref('task')}`);
    await expect(page.getByTestId('delegation-banner')).toBeVisible();
    await shot(page, 'desktop-08-task-delegated');
    await page.goto('/admin/configuration');
    await page.getByRole('tab').last().click();
    await expect(page.getByTestId('inbox-settings')).toBeVisible();
    await shot(page, 'desktop-09-settings');
    await page.context().close();

    const fold = await open(browser, lang, USERS.inboxMgr.email, { width: 884, height: 1104 });
    await fold.goto('/inbox?tab=pending');
    await fold.getByTestId('inbox-row').filter({ hasText: ref('r2') }).getByTestId('inbox-row-link').click();
    await expect(fold.getByTestId('side-panel').getByTestId('rt-heading')).toBeVisible();
    await shot(fold, 'fold-1-panel');
    await fold.context().close();

    const phone = await open(browser, lang, USERS.inboxMgr.email, { width: 390, height: 844 }, true);
    await phone.goto('/inbox?tab=pending');
    await expect(phone.getByTestId('inbox-row').first()).toBeVisible();
    await shot(phone, 'phone-1-list');
    await phone.getByTestId('inbox-row').filter({ hasText: ref('r1') }).click();
    await expect(phone.getByTestId('side-panel').getByTestId('rt-heading')).toBeVisible();
    await shot(phone, 'phone-2-sheet');
    await phone.goto('/inbox?tab=sent');
    await shot(phone, 'phone-3-sent');
    await phone.context().close();
  });
}
