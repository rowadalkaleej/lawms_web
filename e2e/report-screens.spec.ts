/**
 * Screenshots of the feature 09 report screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone, one language at a time (the per-account sign-in limit):
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/report-screens.spec.ts -g "screens ar", wait a minute, then -g "screens en".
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
const roleId = (name: string) => psql(`SELECT id FROM lawms.roles WHERE name = '${name}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

type Ref = { id: string; reference: string };
type Detail = Ref & { version: number; sections: { key: string; version: number }[]; recommendations: { id: string }[] };

const TEXT = {
  ar: {
    item: 'تجديد عقد التوريد مع المورد',
    tpl: ['مذكرة قانونية باعتماد', 'رأي قانوني مباشر'],
    steps: ['مراجعة القائد', 'الاعتماد النهائي'],
    sections: { background: 'الخلفية', facts: 'الوقائع', analysis: 'التحليل القانوني', recs: 'التوصيات' },
    titles: ['مذكرة تجديد عقد التوريد', 'رأي قانوني في شرط الغرامة', 'تقرير متابعة القضية العمالية', 'مذكرة لائحة المشتريات', 'تقرير الامتثال الربعي'],
    addressed: 'مدير الشؤون القانونية',
    body: {
      background: 'طلب المورد تجديد العقد لمدة سنة إضافية بنفس الشروط مع زيادة الأسعار بنسبة ٣٪.',
      facts: 'بدأ العقد في ٢٠٢٤ ولم تسجل مخالفات جوهرية. تأخر التسليم مرتين لمدة لا تتجاوز أسبوعاً.',
      analysis: 'يسمح البند ١٢ بالتجديد باتفاق الطرفين، ولا يمنع النظام زيادة الأسعار ما دامت مكتوبة. **ننصح** بوضع سقف للزيادة.',
    },
    recs: ['تجديد العقد لمدة سنة مع سقف زيادة ٥٪.', 'طلب ضمان بنكي جديد قبل التوقيع.', 'إضافة غرامة تأخير واضحة في الملحق.'],
    returnNote: 'أضف سجل الأسعار للسنوات الثلاث الماضية.', revise: 'تغيرت أرقام الأسعار بعد رد المورد.',
  },
  en: {
    item: 'Supply contract renewal with the supplier',
    tpl: ['Legal memo with approval', 'Direct legal opinion'],
    steps: ['Team lead review', 'Final sign-off'],
    sections: { background: 'Background', facts: 'Facts', analysis: 'Legal analysis', recs: 'Recommendations' },
    titles: ['Supply contract renewal memo', 'Opinion on the penalty clause', 'Labour case follow-up report', 'Purchasing rules memo', 'Quarterly compliance report'],
    addressed: 'Head of legal affairs',
    body: {
      background: 'The supplier asks to renew the contract for one more year on the same terms, with prices up 3%.',
      facts: 'The contract started in 2024 with no major breach. Delivery was late twice, by less than a week each time.',
      analysis: 'Clause 12 allows renewal by agreement, and the rules allow a written price rise. **We advise** a cap on the increase.',
    },
    recs: ['Renew for one year with a 5% price cap.', 'Ask for a new bank guarantee before signing.', 'Add a clear late-delivery penalty to the annex.'],
    returnNote: 'Add the price history for the last three years.', revise: 'Price figures changed after the supplier replied.',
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

  async call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, data?: unknown): Promise<T> {
    const r = await this.ctx.fetch(url, { method, data, headers: { Authorization: `Bearer ${this.token}` } });
    expect(r.ok(), `${method} ${url}: ${await r.text()}`).toBeTruthy();
    return (r.status() === 204 ? undefined : await r.json().catch(() => undefined)) as T;
  }

  get(ref: string): Promise<Detail> { return this.call<Detail>('GET', `/api/reports/${ref}`); }

  async post(r: Ref, route: string, body: Record<string, unknown> = {}): Promise<void> {
    await this.call('POST', `/api/reports/${r.id}/${route}`, { ...body, version: (await this.get(r.reference)).version });
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

interface Data { approved: Ref; issued: Ref; waiting: Ref; draft: Ref; revision: Ref; item: Ref }

async function makeData(lang: 'ar' | 'en'): Promise<Data> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.reports, lawms.report_counters, lawms.report_templates, lawms.tasks, lawms.task_counters, lawms.work_items, lawms.work_item_people,'
    + ' lawms.work_item_counters, lawms.routings, lawms.pending_actions, lawms.notifications CASCADE');
  const people = [USERS.rpMgr, USERS.rpAuthor, USERS.rpLead, USERS.rpChief];
  const [mgrId, authorId, leadId, chiefId] = people.map((p) => userId(p.email));
  const [mgr, author, lead, chief] = await Promise.all(people.map((p) => Client.signIn(p.email)));
  const type = lookup('report_types', 'e2e_memo');
  const sections = [
    { key: 'background', titleEn: TEXT.en.sections.background, titleAr: TEXT.ar.sections.background, kind: 'text', isRequired: true, guidance: lang === 'ar' ? 'سطران أو ثلاثة عن سبب التقرير.' : 'Two or three lines on why this report exists.', defaultText: null },
    { key: 'facts', titleEn: TEXT.en.sections.facts, titleAr: TEXT.ar.sections.facts, kind: 'text', isRequired: true, guidance: null, defaultText: null },
    { key: 'analysis', titleEn: TEXT.en.sections.analysis, titleAr: TEXT.ar.sections.analysis, kind: 'text', isRequired: false, guidance: null, defaultText: null },
    { key: 'recommendations', titleEn: TEXT.en.sections.recs, titleAr: TEXT.ar.sections.recs, kind: 'recommendations', isRequired: false, guidance: null, defaultText: null },
  ];
  const tplBody = (i: number, steps: unknown[]) => ({
    nameEn: TEXT.en.tpl[i], nameAr: TEXT.ar.tpl[i], description: null, reportTypeId: type, sections, steps, version: null,
    requiredAttachments: lang === 'ar' ? ['نسخة العقد الموقعة', 'خطاب المورد'] : ['Signed contract copy', 'Supplier letter'],
  });
  const twoSteps = await mgr.call<{ id: string }>('POST', '/api/report-templates', tplBody(0, [
    { nameEn: TEXT.en.steps[0], nameAr: TEXT.ar.steps[0], roleId: roleId('e2e_rp_lead'), userId: null },
    { nameEn: TEXT.en.steps[1], nameAr: TEXT.ar.steps[1], roleId: null, userId: chiefId },
  ]));
  await mgr.call('POST', '/api/report-templates', tplBody(1, []));

  const item = await mgr.call<Ref>('POST', '/api/work-items', {
    title: t.item, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: authorId, memberIds: [leadId, chiefId, mgrId],
    viewerIds: [], priority: 'high', confidentiality: 'internal', startDate: day(-20), dueDate: day(40),
  });

  const write = async (title: string, onItem: boolean, due: number | null, recs = true): Promise<Ref> => {
    const r = await author.call<Ref>('POST', '/api/reports', {
      templateId: twoSteps.id, title, addressedTo: t.addressed, workItemId: onItem ? item.id : null, taskId: null, level: null,
      dueDate: due === null ? null : day(due), contributorIds: [], confirmAddToWorkItem: true,
    });
    const d = await author.get(r.reference);
    for (const s of d.sections) {
      const body = t.body[s.key as keyof typeof t.body];
      if (body) await author.call('PUT', `/api/reports/${r.id}/sections/${s.key}`, { body, version: s.version });
    }
    if (recs) await author.call('PUT', `/api/reports/${r.id}/recommendations`, { items: t.recs.map((text) => ({ id: null, text })), version: (await author.get(r.reference)).version });
    return r;
  };
  const submit = (r: Ref) => author.post(r, 'submit', { approvers: { 1: leadId }, confirmAddToWorkItem: true });
  const approve = (c: Client, r: Ref) => c.post(r, 'decide', { decision: 'approve', note: null });

  // Approved after one return (history card), on the work item.
  const approved = await write(t.titles[0], true, 5);
  await submit(approved);
  await lead.post(approved, 'decide', { decision: 'return', note: t.returnNote });
  await submit(approved);
  await approve(lead, approved);
  await approve(chief, approved);

  // Issued with a follow-up task.
  const issued = await write(t.titles[1], true, null);
  await submit(issued);
  await approve(lead, issued);
  await approve(chief, issued);
  await mgr.post(issued, 'issue', { issuedOn: day(0), distributeTo: [], message: null });
  const rec = (await mgr.get(issued.reference)).recommendations[0];
  await mgr.call('POST', `/api/reports/${issued.id}/recommendations/${rec.id}/follow-up`, {
    title: t.recs[0], description: null, workItemId: item.id, typeId: null, assigneeId: authorId, dueDate: day(10), priority: 'high', complexity: 'moderate',
    requiresReview: false, confirmAddToWorkItem: true,
  });

  // Waiting for the lead (decide screens), a draft (editor) and a revision.
  const waiting = await write(t.titles[2], true, 2);
  await submit(waiting);
  const draft = await write(t.titles[3], false, 7, false);
  const revision = await write(t.titles[4], false, null);
  await submit(revision);
  await approve(lead, revision);
  await approve(chief, revision);
  await author.post(revision, 'revise', { reason: t.revise });

  for (const c of [mgr, author, lead, chief]) await c.dispose();
  return { approved, issued, waiting, draft, revision, item };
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
  test(`report screens ${lang}`, async ({ browser }) => {
    test.setTimeout(400_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'rp.%'`);
    const data = await makeData(lang);
    const t = TEXT[lang];
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(800);
      await expect(page.locator('body')).not.toContainText(/\breports\.[a-z]+[A-Za-z.]*\b|errors\.Report/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };

    // ── desktop: manager (every permission) ──
    const page = await open(browser, lang, USERS.rpMgr.email, { width: 1440, height: 900 });
    await expect(page.getByTestId('ov-reports')).toBeVisible();
    await shot(page, 'desktop-01-overview-card');
    await page.goto('/reports?tab=all');
    await expect(page.getByTestId('report-row').first()).toBeVisible();
    await page.getByTestId('view-table').click();
    await shot(page, 'desktop-02-list-table');
    await page.getByTestId('view-cards').click();
    await shot(page, 'desktop-03-list-cards');
    await page.getByTestId('view-table').click();
    await page.getByTestId('report-row').filter({ hasText: t.titles[0] }).getByRole('link').first().click();
    await expect(page.getByTestId('side-panel').getByTestId('report-heading')).toBeVisible();
    await shot(page, 'desktop-04-panel');
    await page.goto(`/reports/${data.approved.reference}`);
    await expect(page.getByTestId('report-history')).toBeVisible();
    await shot(page, 'desktop-05-read');
    await page.getByTestId('report-history').scrollIntoViewIfNeeded();
    await shot(page, 'desktop-05b-read-history');
    await page.goto(`/reports/${data.issued.reference}`);
    await expect(page.getByTestId('recs-table')).toBeVisible();
    await page.getByTestId('recs-table').scrollIntoViewIfNeeded();
    await shot(page, 'desktop-06-recommendations');
    await page.getByTestId('rec-row').nth(1).getByTestId('rec-followup').click();
    await expect(page.getByTestId('followup-title')).toBeVisible();
    await shot(page, 'desktop-07-follow-up');
    await page.keyboard.press('Escape');
    await page.goto(`/reports/${data.approved.reference}`);
    await page.getByTestId('report-actions').getByTestId('action-issue').click();
    await expect(page.getByTestId('issue-confirm')).toBeVisible();
    await shot(page, 'desktop-08-issue');
    await page.keyboard.press('Escape');
    await page.goto(`/reports/${data.revision.reference}`);
    await expect(page.getByTestId('revision-banner')).toBeVisible();
    await shot(page, 'desktop-09-revision');
    await page.goto(`/reports/${data.revision.reference}/versions/1`);
    await expect(page.getByTestId('version-banner')).toBeVisible();
    await shot(page, 'desktop-10-version-1');
    await page.goto('/reports');
    await page.getByTestId('new-report').click();
    await expect(page.getByTestId('side-panel').getByTestId('report-template').first()).toBeVisible();
    await page.getByTestId('side-panel').getByTestId('report-template').first().click();
    await page.getByTestId('side-panel').getByTestId('report-title').fill(t.titles[3]);
    await shot(page, 'desktop-11-create');
    await page.goto('/admin/templates');
    await expect(page.getByText(t.tpl[0])).toBeVisible();
    await shot(page, 'desktop-12-templates');
    await page.getByText(t.tpl[0]).click();
    await expect(page.getByTestId('template-step').first()).toBeVisible();
    await shot(page, 'desktop-13-template-editor');
    await page.goto(`/work-items/${data.item.reference}`);
    await page.getByTestId('detail-tab-reports').click();
    await page.waitForTimeout(600);
    await shot(page, 'desktop-14-work-item-reports');
    await page.goto('/admin/configuration');
    await page.getByRole('tab', { name: lang === 'ar' ? 'التقارير' : 'Reports' }).click();
    await page.waitForTimeout(600);
    await shot(page, 'desktop-15-settings');
    await page.goto(`/reports/${data.approved.reference}/print`);
    await expect(page.getByTestId('print-cover')).toBeVisible();
    await shot(page, 'desktop-16-print', true);
    await page.goto(`/reports/${data.draft.reference}/print`);
    await expect(page.getByTestId('print-watermark')).toBeVisible();
    await shot(page, 'desktop-17-print-draft');
    await page.context().close();

    // ── desktop: author edits and submits ──
    const author = await open(browser, lang, USERS.rpAuthor.email, { width: 1440, height: 900 });
    await author.goto(`/reports/${data.draft.reference}`);
    await expect(author.getByTestId('report-editors')).toBeVisible();
    await shot(author, 'desktop-18-edit', true);
    await author.getByTestId('report-actions').getByTestId('action-submit').click();
    await expect(author.getByTestId('submit-step').first()).toBeVisible();
    await author.getByTestId('submit-approver-1').click();
    await author.getByRole('option').first().click();
    await shot(author, 'desktop-19-submit');
    await author.context().close();

    // ── desktop: approver decides ──
    const lead = await open(browser, lang, USERS.rpLead.email, { width: 1440, height: 900 });
    await lead.goto('/reports?tab=decide');
    await expect(lead.getByTestId('report-row').first()).toBeVisible();
    await shot(lead, 'desktop-20-to-approve');
    await lead.goto(`/reports/${data.waiting.reference}`);
    await expect(lead.getByTestId('decide-bar')).toBeVisible();
    await shot(lead, 'desktop-21-decide-bar');
    await lead.getByTestId('bar-return').click();
    await lead.getByTestId('decide-note').fill(t.returnNote);
    await shot(lead, 'desktop-22-return');
    await lead.context().close();

    // ── foldable (884 × 1104): table list (A), list and report side by side (B), quick decide (C) ──
    const fold = await open(browser, lang, USERS.rpLead.email, { width: 884, height: 1104 });
    await fold.goto('/reports?tab=all');
    await expect(fold.getByTestId('report-row').first()).toBeVisible();
    await fold.getByTestId('view-table').click();
    await shot(fold, 'fold-1-list');
    await fold.getByTestId('report-row').filter({ hasText: t.titles[0] }).getByRole('link').first().click();
    await expect(fold.getByTestId('side-panel').getByTestId('report-heading')).toBeVisible();
    await shot(fold, 'fold-2-two-panes');
    await fold.goto('/reports?tab=decide');
    await fold.getByTestId('report-row').first().getByRole('link').first().click();
    await expect(fold.getByTestId('side-panel').getByTestId('decide-bar')).toBeVisible();
    await shot(fold, 'fold-3-quick-decide');
    await fold.context().close();

    // ── phone (390 × 844): cards (A), reading with the decision bar (B), decision sheet (C) ──
    const phone = await open(browser, lang, USERS.rpLead.email, { width: 390, height: 844 }, true);
    await phone.goto('/reports?tab=all');
    await expect(phone.getByTestId('report-row').first()).toBeVisible();
    await shot(phone, 'phone-1-cards');
    await phone.goto(`/reports/${data.waiting.reference}`);
    await expect(phone.getByTestId('phone-decide-bar')).toBeVisible();
    expect(await phone.evaluate(() => document.querySelector('lawms-report-detail')!.scrollWidth)).toBeLessThanOrEqual(392);
    await shot(phone, 'phone-2-read-decide-bar');
    await phone.getByTestId('phone-approve').click();
    await expect(phone.getByTestId('decide-confirm')).toBeVisible();
    await shot(phone, 'phone-3-decide-sheet');
    await phone.context().close();
  });
}
