/**
 * Screenshots of the feature 05 screens (AR + EN; desktop, foldable, phone) for review; skipped unless
 * E2E_SCREENS names an output folder. Run alone:
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/work-item-screens.spec.ts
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
const categoryId = (code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = 'work_item_categories' AND code = '${code}'`);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const TEXT = {
  ar: {
    a: 'مراجعة عقد التوريد السنوي', b: 'رأي قانوني بشأن لائحة المشتريات الجديدة', c: 'تسوية نزاع إيجار المستودع', d: 'متابعة قضية التعويض',
    e: 'إشعار قديم بانتهاء عقد الصيانة', f: 'نسخة مكررة من طلب المراجعة', g: 'تحديث نموذج اتفاقية السرية',
    desc: 'مراجعة البنود المالية وشروط التجديد قبل التوقيع، والتأكد من مطابقتها للسياسة المعتمدة.',
    u1: 'أُرسلت المسودة الأولى إلى المورد مع ملاحظاتنا على بند الغرامات.', u2: 'المورد طلب أسبوعاً إضافياً للرد على الملاحظات.',
    c1: 'أرفقت النسخة المعدلة من العقد، يرجى المراجعة.', c2: 'تمت المراجعة، لا ملاحظات إضافية.', outcome: 'تمت التسوية ودياً وتوقيع محضر الاتفاق.',
    hold: 'بانتظار مستندات من الجهة المقابلة.', reason: 'انتهى الغرض منه.', del: 'مكرر لطلب آخر.',
    md: '# ملاحظات الاجتماع\n\n- مراجعة بند الغرامات\n- **القرار:** المتابعة مع المورد\n',
  },
  en: {
    a: 'Annual supply contract review', b: 'Legal opinion on the new purchasing rules', c: 'Warehouse lease dispute settlement', d: 'Compensation case follow-up',
    e: 'Old maintenance contract expiry notice', f: 'Duplicate review request', g: 'Update the NDA template',
    desc: 'Review the financial terms and renewal conditions before signing, and check them against the approved policy.',
    u1: 'First draft sent to the supplier with our notes on the penalty clause.', u2: 'The supplier asked for one more week to answer our notes.',
    c1: 'I attached the revised contract, please review.', c2: 'Reviewed, no further notes.', outcome: 'Settled amicably and the agreement was signed.',
    hold: 'Waiting for documents from the other party.', reason: 'No longer needed.', del: 'Duplicate of another request.',
    md: '# Meeting notes\n\n- Review the penalty clause\n- **Decision:** follow up with the supplier\n',
  },
} as const;

/** A small valid one-page PDF. */
function tinyPdf(): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>'];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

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

  async version(reference: string): Promise<number> { return (await this.call<{ version: number }>('GET', `/api/work-items/${reference}`)).version; }

  async create(body: Record<string, unknown>): Promise<{ id: string; reference: string }> {
    return this.call('POST', '/api/work-items', { description: null, memberIds: [], viewerIds: [], priority: 'medium', confidentiality: 'internal', startDate: null, dueDate: null, ...body });
  }

  async step(item: { id: string; reference: string }, action: string, body: Record<string, unknown> = {}): Promise<void> {
    await this.call('POST', `/api/work-items/${item.id}/${action}`, { ...body, version: await this.version(item.reference) });
  }

  async attach(itemId: string, name: string, mimeType: string, buffer: Buffer): Promise<void> {
    const r = await this.ctx.post(`/api/work-items/${itemId}/attachments`, { headers: { Authorization: `Bearer ${this.token}` }, multipart: { files: { name, mimeType, buffer } } });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  async remove(itemId: string, body: Record<string, unknown>): Promise<void> {
    const r = await this.ctx.fetch(`/api/work-items/${itemId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${this.token}` }, data: body });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

async function makeData(lang: 'ar' | 'en'): Promise<Record<string, { id: string; reference: string }>> {
  const t = TEXT[lang];
  psql('TRUNCATE lawms.work_items, lawms.deleted_records, lawms.work_item_counters CASCADE');
  const ids = { owner: userId(USERS.wiOwner.email), member: userId(USERS.wiMember.email), lead: userId(USERS.wiLead.email), phone: userId(USERS.wiPhone.email) };
  const [contract, kase, opinion] = [categoryId('e2e_contract'), categoryId('e2e_case'), categoryId('e2e_opinion')];
  const owner = await Client.signIn(USERS.wiOwner.email);
  const chief = await Client.signIn(USERS.wiManager.email);
  const settings = await chief.call<Record<string, unknown>>('GET', '/api/admin/work-item-settings');
  await chief.call('PUT', '/api/admin/work-item-settings', { ...settings, deleteAfterArchiveDays: 0 });

  const a = await owner.create({ title: t.a, description: t.desc, categoryId: contract, ownerId: ids.owner, memberIds: [ids.member, ids.phone], priority: 'urgent', startDate: day(-12), dueDate: day(3) });
  await owner.step(a, 'start', { reason: null });
  await owner.call('POST', `/api/work-items/${a.id}/updates`, { kind: 'update', body: t.u1 });
  await owner.call('POST', `/api/work-items/${a.id}/updates`, { kind: 'delay', body: t.u2 });
  await owner.call('POST', `/api/work-items/${a.id}/comments`, { body: t.c1, mentionedUserIds: [] });
  await owner.attach(a.id, lang === 'ar' ? 'مسودة-العقد.pdf' : 'contract-draft.pdf', 'application/pdf', tinyPdf());
  await owner.attach(a.id, lang === 'ar' ? 'ملاحظات.md' : 'notes.md', 'text/markdown', Buffer.from(t.md));

  const b = await owner.create({ title: t.b, description: t.desc, categoryId: opinion, ownerId: ids.member, priority: 'high', confidentiality: 'confidential', dueDate: day(10) });
  const c = await owner.create({ title: t.c, description: t.desc, categoryId: kase, ownerId: ids.owner, memberIds: [ids.lead], priority: 'medium', confidentiality: 'restricted', startDate: day(-30), dueDate: day(-2) });
  await owner.step(c, 'start', { reason: null });
  await owner.step(c, 'close', { outcome: t.outcome, exceptionReason: null, approverId: ids.lead });
  const d = await owner.create({ title: t.d, categoryId: kase, ownerId: ids.owner, priority: 'low', dueDate: day(20) });
  await owner.step(d, 'hold', { reason: t.hold });
  const g = await owner.create({ title: t.g, categoryId: contract, ownerId: ids.phone, priority: 'medium', startDate: day(-20), dueDate: day(-1) });

  const e = await chief.create({ title: t.e, categoryId: contract, ownerId: userId(USERS.wiManager.email), priority: 'low' });
  await chief.step(e, 'close', { outcome: t.reason, exceptionReason: null, approverId: null });
  await chief.step(e, 'archive', { reason: t.reason });
  const f = await chief.create({ title: t.f, categoryId: opinion, ownerId: userId(USERS.wiManager.email), priority: 'low' });
  await chief.step(f, 'close', { outcome: t.reason, exceptionReason: null, approverId: null });
  await chief.step(f, 'archive', { reason: t.reason });
  await chief.remove(f.id, { reason: t.del, confirmReference: f.reference, password: PASSWORD });
  await owner.dispose();
  await chief.dispose();
  return { a, b, c, d, e, g };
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
  test(`work item screens ${lang}`, async ({ browser }) => {
    test.setTimeout(300_000);
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'wi.%'`);
    const items = await makeData(lang);
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(700);
      await expect(page.locator('body')).not.toContainText(/workItems\.|deleted\.[a-z]|errors\.(WorkItem|Attachment)/);
      await page.screenshot({ path: `${out}/${lang}-${name}.png`, fullPage: full });
    };
    const desktop = { width: 1440, height: 900 };

    // Lead: list (A), panel (B), page tabs (A), closure approval card.
    const lead = await open(browser, lang, USERS.wiLead.email, desktop);
    await lead.goto('/work-items?tab=all');
    await expect(lead.getByTestId('wi-row').first()).toBeVisible();
    await shot(lead, 'desktop-01-list');
    await lead.getByTestId('wi-filters').click();
    await shot(lead, 'desktop-02-list-filters');
    await lead.getByTestId('wi-filters').click();
    await lead.getByTestId('wi-row').filter({ hasText: items['a'].reference }).locator('a.ttl').click();
    await expect(lead.getByTestId('side-panel').getByTestId('wi-heading')).toBeVisible();
    await shot(lead, 'desktop-03-panel');
    await lead.goto(`/work-items/${items['c'].reference}`);
    await expect(lead.getByTestId('closure-card')).toBeVisible();
    await shot(lead, 'desktop-04-closure-approval');
    await lead.goto(`/work-items/${items['a'].reference}`);
    await expect(lead.getByTestId('wi-heading')).toBeVisible();
    await shot(lead, 'desktop-05-page-summary');
    await lead.goto(`/work-items/${items['a'].reference}?tab=updates`);
    await shot(lead, 'desktop-06-page-updates');
    await lead.goto(`/work-items/${items['a'].reference}?tab=history`);
    await shot(lead, 'desktop-07-page-history');
    await lead.context().close();

    // Owner: files, create panel, close dialog with approver, who can see it.
    const owner = await open(browser, lang, USERS.wiOwner.email, desktop);
    await owner.goto(`/work-items/${items['a'].reference}?tab=files`);
    await expect(owner.getByTestId('file-row').first()).toBeVisible();
    await shot(owner, 'desktop-08-files');
    await owner.getByTestId('file-preview').last().click();
    await expect(owner.getByTestId('preview')).toBeVisible();
    await shot(owner, 'desktop-09-preview-markdown');
    await owner.keyboard.press('Escape');
    await owner.goto(`/work-items/${items['a'].reference}?tab=comments`);
    await shot(owner, 'desktop-10-comments');
    await owner.getByTestId('action-close').first().click();
    await expect(owner.getByTestId('close-outcome')).toBeVisible();
    await owner.getByTestId('close-outcome').fill(TEXT[lang].outcome);
    await shot(owner, 'desktop-11-close-dialog');
    await owner.keyboard.press('Escape');
    await owner.getByTestId('action-more').first().click();
    await owner.getByTestId('action-manage_people').click();
    await expect(owner.getByTestId('who-can-see')).toBeVisible();
    await owner.getByTestId('access-level-restricted').click();
    await shot(owner, 'desktop-12-access');
    await owner.goto('/work-items?new=1');
    await expect(owner.getByTestId('side-panel').getByTestId('wi-title')).toBeVisible();
    await owner.getByTestId('wi-title').fill(TEXT[lang].g);
    await owner.getByTestId('level-confidential').click();
    await shot(owner, 'desktop-13-create');
    await owner.context().close();

    // Chief: archived item with delete, delete dialog, deleted records, settings.
    const chief = await open(browser, lang, USERS.wiManager.email, desktop);
    await chief.goto(`/work-items/${items['e'].reference}`);
    await expect(chief.getByTestId('wi-archived')).toBeVisible();
    await shot(chief, 'desktop-14-archived');
    await chief.getByTestId('banner-delete').click();
    await chief.getByTestId('delete-reason').fill(TEXT[lang].del);
    await shot(chief, 'desktop-15-delete-dialog');
    await chief.keyboard.press('Escape');
    await chief.goto('/admin/deleted-records');
    await chief.getByTestId('deleted-row').first().getByRole('button').first().click();
    await expect(chief.getByTestId('deleted-record')).toBeVisible();
    await shot(chief, 'desktop-16-deleted-records');
    await chief.goto('/admin/configuration');
    await chief.getByRole('tab').nth(2).click();
    await expect(chief.getByTestId('wi-settings')).toBeVisible();
    await shot(chief, 'desktop-17-settings');
    await chief.context().close();

    // Foldable / tablet (B): list and details side by side.
    const fold = await open(browser, lang, USERS.wiMember.email, { width: 884, height: 1104 });
    await fold.goto('/work-items');
    await fold.getByText(TEXT[lang].a).first().click();
    await expect(fold.getByTestId('wi-pane').getByTestId('wi-heading')).toBeVisible();
    await shot(fold, 'fold-1-two-panes');
    await fold.context().close();

    // Phone (B): cards, details in a bottom sheet, new item page.
    const phone = await open(browser, lang, USERS.wiPhone.email, { width: 390, height: 844 }, true);
    await phone.goto('/work-items');
    await expect(phone.getByText(TEXT[lang].a).first()).toBeVisible();
    await shot(phone, 'phone-1-list');
    await phone.getByText(TEXT[lang].a).first().click();
    await expect(phone.getByTestId('side-panel').getByTestId('wi-heading')).toBeVisible();
    await shot(phone, 'phone-2-sheet');
    await phone.goto('/work-items/new');
    await expect(phone.getByTestId('wi-title')).toBeVisible();
    await shot(phone, 'phone-3-create');
    await phone.context().close();
  });
}
