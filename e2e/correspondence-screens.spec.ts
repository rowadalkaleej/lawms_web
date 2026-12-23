/**
 * Screenshots of the feature 10 correspondence screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone, one language at a time (the per-account sign-in limit):
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/correspondence-screens.spec.ts -g "screens ar", wait a minute, then -g "screens en".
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
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

type Ref = { id: string; reference: string; version: number };

const TEXT = {
  ar: {
    item: 'تجديد رخصة المبنى الرئيسي', secret: 'نزاع عقد المقاول',
    letters: [
      ['طلب استكمال مستندات الرخصة', 'الجهة البلدية'], ['خطاب الرد على طلب المستندات', 'الجهة البلدية'], ['مطالبة بمستحقات الدفعة الأخيرة', 'شركة المقاولات'],
      ['دعوة لحضور ورشة الأنظمة الجديدة', 'الغرفة التجارية'], ['طلب رأي في بند الضمان', 'إدارة المشتريات'], ['إشعار بتغيير العنوان', 'مزود الخدمة'],
    ],
    summary: 'تطلب الجهة البلدية استكمال ثلاثة مستندات قبل تجديد رخصة المبنى: مخطط السلامة، وشهادة الدفاع المدني، وصورة الصك.',
    note: 'اذكر رقم الرخصة السابقة في الفقرة الأولى.', followUp: 'تجهيز مخطط السلامة المحدث', ask: 'هل البند مطابق للائحة المشتريات؟',
    page: ['خطاب', 'السلام عليكم ورحمة الله وبركاته', 'نشير إلى طلبكم تجديد رخصة المبنى، ونأمل تزويدنا بالمستندات التالية خلال خمسة أيام عمل:', '١. مخطط السلامة المحدث', '٢. شهادة الدفاع المدني', '٣. صورة الصك', 'وتقبلوا تحياتنا'],
    file: 'خطاب الجهة.png',
  },
  en: {
    item: 'Main building licence renewal', secret: 'Contractor dispute',
    letters: [
      ['Request to complete the licence documents', 'City council'], ['Answer to the document request', 'City council'], ['Claim for the last payment', 'Building contractor'],
      ['Invitation to the new rules workshop', 'Chamber of commerce'], ['Opinion on the warranty clause', 'Purchasing'], ['Change of address notice', 'Service provider'],
    ],
    summary: 'The city council asks for three documents before it renews the building licence: the safety plan, the civil defence certificate and a copy of the deed.',
    note: 'Mention the old licence number in the first paragraph.', followUp: 'Prepare the updated safety plan', ask: 'Does the clause match the purchasing rules?',
    page: ['Letter', 'Dear Sir or Madam,', 'We refer to your request to renew the building licence. Please send us these documents within five working days:', '1. Updated safety plan', '2. Civil defence certificate', '3. Copy of the deed', 'Yours faithfully'],
    file: 'council letter.png',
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

  async post(l: Ref, route: string, body: Record<string, unknown> = {}): Promise<void> {
    const { version } = await this.call<Ref>('GET', `/api/correspondence/${l.reference}`);
    await this.call('POST', `/api/correspondence/${l.id}/${route}`, { ...body, version });
  }

  async file(l: Ref, name: string, buffer: Buffer): Promise<void> {
    const r = await this.ctx.post(`/api/correspondence/${l.id}/attachments`, {
      headers: { Authorization: `Bearer ${this.token}` }, multipart: { files: { name, mimeType: 'image/png', buffer } },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

/** A letter page as a picture, so the preview has something to show. */
async function letterImage(browser: Browser, lang: 'ar' | 'en'): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
  const [title, ...lines] = TEXT[lang].page;
  await page.setContent(`<body dir="${lang === 'ar' ? 'rtl' : 'ltr'}" style="margin:70px;font:22px/2.1 sans-serif;color:#222"><h1 style="font-size:30px">${title}</h1>${lines.map((l) => `<p>${l}</p>`).join('')}</body>`);
  const png = await page.screenshot();
  await page.close();
  return png;
}

interface Data { original: Ref; waiting: Ref; draft: Ref; asked: Ref; item: Ref; task: string }

async function makeData(browser: Browser, lang: 'ar' | 'en'): Promise<Data> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.correspondence, lawms.correspondence_counters, lawms.tasks, lawms.task_counters, lawms.work_items, lawms.work_item_people,'
    + ' lawms.work_item_counters, lawms.routings, lawms.pending_actions, lawms.notifications CASCADE');
  const people = [USERS.coMgr, USERS.coReg, USERS.coResp, USERS.coAppr];
  const [mgrId, regId, respId, apprId] = people.map((p) => userId(p.email));
  const [reg, resp] = await Promise.all([USERS.coReg, USERS.coResp].map((p) => Client.signIn(p.email)));
  const png = await letterImage(browser, lang);
  const item = (title: string, confidentiality: string) => reg.call<Ref>('POST', '/api/work-items', {
    title, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: regId, memberIds: [mgrId, respId, apprId], viewerIds: [], priority: 'high',
    confidentiality, startDate: null, dueDate: day(30),
  });
  const work = await item(t.item, 'internal');
  const secret = await item(t.secret, 'restricted');
  const letter = (c: Client, i: number, type: string, direction: string, body: Record<string, unknown>) => c.call<Ref>('POST', '/api/correspondence', {
    type, direction, subject: t.letters[i][0], party: t.letters[i][1], partyReference: i % 2 ? null : `REF/${120 + i}`, letterDate: day(-6), summary: null, responsibleId: respId,
    workItemId: null, taskId: null, replyToId: null, replyRequired: !!body['replyDueDate'], replyDueDate: null, ...body,
  });

  const original = await letter(reg, 0, 'incoming', 'received', { workItemId: work.id, replyDueDate: day(3), summary: t.summary });
  await reg.file(original, t.file, png);
  await resp.post(original, 'start');
  const followUp = await resp.call<{ taskReference: string }>('POST', `/api/correspondence/${original.id}/follow-up`, {
    title: t.followUp, description: null, workItemId: work.id, withoutWorkItem: false, typeId: lookup('task_types', 'e2e_drafting'), assigneeId: regId, dueDate: day(2),
    priority: 'high', complexity: null, requiresReview: false, confirmAddToWorkItem: false,
  });
  const waiting = await letter(resp, 1, 'outgoing', 'sent', { replyToId: original.id, letterDate: day(0), summary: t.summary });
  await resp.file(waiting, t.file, png);
  await resp.post(waiting, 'submit', { approverId: apprId });

  await letter(reg, 2, 'incoming', 'received', { workItemId: secret.id, replyDueDate: day(1) });
  psql(`UPDATE lawms.correspondence SET reply_due_date = (now() AT TIME ZONE 'Asia/Riyadh')::date - 2 WHERE subject = '${t.letters[2][0]}'`);
  await letter(reg, 3, 'incoming', 'received', {});
  const asked = await letter(resp, 4, 'internal', 'received', { replyDueDate: day(6) });
  await resp.call('POST', '/api/routings', {
    subjectKind: 'correspondence', subjectId: asked.id, purpose: 'response', recipientIds: [regId], instructions: t.ask, priority: 'medium', dueDate: day(4),
    requiresAck: false, addAsMembers: false,
  });
  const draft = await letter(resp, 5, 'outgoing', 'sent', { letterDate: day(0) });
  await resp.file(draft, t.file, png);
  await reg.dispose();
  await resp.dispose();
  return { original, waiting, draft, asked, item: work, task: followUp.taskReference };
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

const DESKTOP = { width: 1440, height: 900 };

for (const lang of ['ar', 'en'] as const) {
  test(`correspondence screens ${lang}`, async ({ browser }) => {
    test.setTimeout(400_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'co.%'`);
    const data = await makeData(browser, lang);
    const t = TEXT[lang];
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(700);
      await expect(page.locator('body')).not.toContainText(/\bcorrespondence\.[a-z]+[A-Za-z._]*\b|errors\.Correspondence/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };
    const more = async (page: Page, name: string) => {
      const direct = page.getByTestId('letter-actions').getByTestId(`action-${name}`);
      await expect(page.getByTestId('action-more')).toBeVisible();
      if (!(await direct.isVisible())) await page.getByTestId('action-more').click();
      await page.getByTestId(`action-${name}`).click();
    };

    // ── desktop: the responsible person ──
    const page = await open(browser, lang, USERS.coResp.email, DESKTOP);
    await page.goto('/correspondence?tab=all');
    await expect(page.getByTestId('letter-row')).toHaveCount(6);
    await shot(page, 'desktop-01-list');
    await page.getByTestId('letter-filters').click();
    await shot(page, 'desktop-02-filters');
    await page.getByTestId('letter-row').filter({ hasText: t.letters[0][0] }).getByRole('link').first().click();
    await expect(page.getByTestId('side-panel').getByTestId('letter-heading')).toBeVisible();
    await shot(page, 'desktop-03-panel');
    await page.goto(`/correspondence/${data.original.reference}`);
    await expect(page.getByTestId('letter-preview').locator('img')).toBeVisible();
    await shot(page, 'desktop-04-letter');
    await shot(page, 'desktop-05-letter-full', true);
    await more(page, 'reply');
    await expect(page.getByTestId('reply-to')).toBeVisible();
    await shot(page, 'desktop-06-reply');
    await page.goto('/correspondence');
    await page.getByTestId('new-letter').click();
    await page.getByTestId('letter-type-incoming').click();
    await page.getByTestId('letter-subject').fill(t.letters[0][0]);
    await page.getByTestId('letter-party').fill(t.letters[0][1]);
    await shot(page, 'desktop-07-register');
    await page.goto(`/correspondence/${data.draft.reference}`);
    await more(page, 'submit');
    await expect(page.getByTestId('letter-approver')).toBeVisible();
    await shot(page, 'desktop-08-submit');
    await page.keyboard.press('Escape');
    await page.goto(`/correspondence/${data.original.reference}`);
    await more(page, 'close');
    await expect(page.getByTestId('reason-input')).toBeVisible();
    await shot(page, 'desktop-09-close-without-reply');
    await page.keyboard.press('Escape');
    await page.goto(`/correspondence/${data.asked.reference}`);
    await more(page, 'create_follow_up');
    await expect(page.getByTestId('followup-title')).toBeVisible();
    await shot(page, 'desktop-10-follow-up');
    await page.keyboard.press('Escape');
    await more(page, 'link');
    await expect(page.getByTestId('link-item')).toBeVisible();
    await shot(page, 'desktop-11-link');
    await page.goto('/calendar');
    await expect(page.getByText(data.original.reference).first()).toBeVisible();
    await shot(page, 'desktop-12-calendar');
    await page.goto(`/work-items/${data.item.reference}`);
    await page.getByTestId('detail-tab-correspondence').click();
    await expect(page.getByTestId('record-letters').locator('li')).toHaveCount(2);
    await shot(page, 'desktop-13-work-item');
    await page.goto(`/tasks/${data.task}`);
    await expect(page.getByTestId('task-source-letter')).toBeVisible();
    await shot(page, 'desktop-14-task');
    await page.context().close();

    // ── desktop: the registrar gets the question, the approver decides ──
    const reg = await open(browser, lang, USERS.coReg.email, DESKTOP);
    await reg.goto('/inbox?tab=pending');
    await reg.getByTestId('inbox-row').filter({ hasText: t.letters[4][0] }).getByTestId('inbox-row-link').click();
    await expect(reg.getByTestId('side-panel').getByTestId('rt-record')).toBeVisible();
    await shot(reg, 'desktop-15-inbox');
    await reg.context().close();
    const appr = await open(browser, lang, USERS.coAppr.email, DESKTOP);
    await appr.goto(`/correspondence/${data.waiting.reference}`);
    await expect(appr.getByTestId('decide-bar')).toBeVisible();
    await shot(appr, 'desktop-16-decide-bar');
    await appr.getByTestId('bar-return').click();
    await appr.getByTestId('decide-note').fill(t.note);
    await shot(appr, 'desktop-17-return');
    await appr.context().close();

    // ── foldable (884 × 1104) ──
    const fold = await open(browser, lang, USERS.coAppr.email, { width: 884, height: 1104 });
    await fold.goto('/correspondence?tab=all');
    await expect(fold.getByTestId('letter-row').first()).toBeVisible();
    await shot(fold, 'fold-1-list');
    await fold.getByTestId('letter-row').filter({ hasText: t.letters[1][0] }).getByRole('link').first().click();
    await expect(fold.getByTestId('side-panel').getByTestId('decide-bar')).toBeVisible();
    await shot(fold, 'fold-2-panel');
    await fold.goto(`/correspondence/${data.original.reference}`);
    await expect(fold.getByTestId('letter-facts')).toBeVisible();
    await shot(fold, 'fold-3-letter');
    await fold.context().close();

    // ── phone (390 × 844) ──
    const phone = await open(browser, lang, USERS.coAppr.email, { width: 390, height: 844 }, true);
    await phone.goto('/correspondence?tab=all');
    await expect(phone.getByTestId('letter-row').first()).toBeVisible();
    await shot(phone, 'phone-1-cards');
    await phone.goto(`/correspondence/${data.waiting.reference}`);
    await expect(phone.getByTestId('phone-decide-bar')).toBeVisible();
    expect(await phone.evaluate(() => document.querySelector('lawms-letter-detail')!.scrollWidth)).toBeLessThanOrEqual(392);
    await shot(phone, 'phone-2-letter');
    await shot(phone, 'phone-3-letter-full', true);
    await phone.getByTestId('phone-approve').click();
    await expect(phone.getByTestId('decide-confirm')).toBeVisible();
    await shot(phone, 'phone-4-decide-sheet');
    await phone.goto('/correspondence/new?type=incoming');
    await expect(phone.getByTestId('letter-subject')).toBeVisible();
    await shot(phone, 'phone-5-register', true);
    await phone.context().close();
  });
}
