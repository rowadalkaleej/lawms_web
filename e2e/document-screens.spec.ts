/**
 * Screenshots of the feature 11 document screens (AR + EN; desktop, foldable, phone) for review; skipped unless E2E_SCREENS names
 * an output folder. Run alone, one language at a time (the per-account sign-in limit):
 * E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/document-screens.spec.ts -g "screens ar", wait a minute, then -g "screens en".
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

type Lang = 'ar' | 'en';
type Ref = { id: string; reference: string; version: number };

const TEXT = {
  ar: {
    item: 'تجديد عقد إيجار الفرع الرئيسي', lease: 'عقد إيجار الفرع الرئيسي', policy: 'سياسة الإجازات الجديدة', form: 'نموذج أمر شراء', memo: 'محضر اجتماع مجلس الإدارة',
    evidence: 'صور معاينة الموقع', old: 'عقد صيانة منتهي', gone: 'عقد توريد قديم', draft: 'ملحق الأسعار',
    note: ['المسودة الأولى', 'نسخة بالخطأ', 'النسخة الموقعة بعد تعديل بند التجديد'], withdraw: 'رُفع ملف فرع آخر بالخطأ.', hold: 'مطلوب دليلًا في الدعوى المنظورة لدى المحكمة.',
    archive: 'انتهت مدة العقد.', remove: 'انتهت مدة الحفظ.', ask: 'للاطلاع قبل اجتماع الأحد.', description: 'العقد الموقّع مع مالك المبنى لمدة خمس سنوات، ويشمل المواقف والمستودع.',
    page: ['عقد إيجار', 'الطرف الأول: المؤجر', 'الطرف الثاني: المستأجر', 'المدة: خمس سنوات تبدأ من تاريخ التوقيع', 'الأجرة: تُدفع على أربع دفعات في السنة', 'التجديد: باتفاق مكتوب قبل ستين يومًا'],
    file: 'عقد الإيجار', person: 'قائد الفريق',
  },
  en: {
    item: 'Main branch lease renewal', lease: 'Main branch lease agreement', policy: 'New leave policy', form: 'Purchase order form', memo: 'Board meeting minutes',
    evidence: 'Site visit pictures', old: 'Expired maintenance contract', gone: 'Old supply contract', draft: 'Price annex',
    note: ['First draft', 'Uploaded by mistake', 'Signed copy after the change to the renewal clause'], withdraw: 'The file of another branch was uploaded by mistake.',
    hold: 'Needed as evidence in a case before the court.', archive: 'The contract has ended.', remove: 'It no longer has to be kept.', ask: 'Please read before the Sunday meeting.',
    description: 'The signed contract with the owner of the building for five years, with the parking and the storeroom.',
    page: ['Lease agreement', 'First party: the owner', 'Second party: the tenant', 'Term: five years from the day of signing', 'Rent: paid in four parts a year', 'Renewal: by a written agreement sixty days before the end'],
    file: 'lease', person: 'Captain',
  },
} as const;

class Client {
  private constructor(private readonly ctx: APIRequestContext, private readonly token: string, readonly id: string) {}

  static async signIn(email: string): Promise<Client> {
    const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Origin: 'http://localhost:4200', 'X-LAWMS-CSRF': '1' } });
    const r = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return new Client(ctx, (await r.json()).accessToken, userId(email));
  }

  async call<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, data?: unknown): Promise<T> {
    const r = await this.ctx.fetch(url, { method, data, headers: { Authorization: `Bearer ${this.token}` } });
    expect(r.ok(), `${method} ${url}: ${await r.text()}`).toBeTruthy();
    return (r.status() === 204 ? undefined : await r.json().catch(() => undefined)) as T;
  }

  /** An action that takes the row version. */
  async act(d: Ref, route: string, body: Record<string, unknown> = {}): Promise<void> {
    const { version } = await this.call<Ref>('GET', `/api/documents/${d.reference}`);
    await this.call('POST', `/api/documents/${d.id}/${route}`, { ...body, version });
  }

  document(title: string, category: string, name: string, buffer: Buffer, body: Record<string, unknown> = {}): Promise<Ref> {
    return this.upload<Ref>('/api/documents', { data: JSON.stringify({ title, categoryId: lookup('document_categories', category), confidentiality: 'internal', ...body }) }, name, buffer);
  }

  addVersion(d: Ref, basedOn: number, note: string, name: string, buffer: Buffer): Promise<unknown> {
    return this.upload(`/api/documents/${d.id}/versions`, { basedOn: String(basedOn), note }, name, buffer);
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }

  private async upload<T>(url: string, fields: Record<string, string>, name: string, buffer: Buffer): Promise<T> {
    const r = await this.ctx.post(url, { headers: { Authorization: `Bearer ${this.token}` }, multipart: { ...fields, file: { name, mimeType: 'image/png', buffer } } });
    expect(r.ok(), `POST ${url}: ${await r.text()}`).toBeTruthy();
    return (await r.json()) as T;
  }
}

/** Pages of a contract as pictures, so the preview has something to show; `mark` makes each one a different file. */
async function pictures(browser: Browser, lang: Lang): Promise<(mark: string) => Promise<Buffer>> {
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
  const [title, ...lines] = TEXT[lang].page;
  return async (mark) => {
    await page.setContent(`<body dir="${lang === 'ar' ? 'rtl' : 'ltr'}" style="margin:70px;font:22px/2.1 sans-serif;color:#222"><h1 style="font-size:30px">${title}</h1>${lines.map((l) => `<p>${l}</p>`).join('')}<small>${mark}</small></body>`);
    return page.screenshot();
  };
}

interface Data { lease: Ref; memo: Ref; draft: Ref; old: Ref; item: Ref; gone: Ref }

async function makeData(lang: Lang, emp: Client, lead: Client, mgr: Client, picture: (mark: string) => Promise<Buffer>): Promise<Data> {
  const t = TEXT[lang];
  const [apprId, outId] = [USERS.dcAppr, USERS.dcOut].map((u) => userId(u.email));
  const item = await emp.call<Ref>('POST', '/api/work-items', {
    title: t.item, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: emp.id, memberIds: [lead.id, outId], viewerIds: [], priority: 'high',
    confidentiality: 'internal', startDate: null, dueDate: null,
  });
  const onItem = { linkKind: 'work_item', linkId: item.id };
  const lease = await emp.document(t.lease, 'e2e_agreements', `${t.file} 1.png`, await picture('1'), { ...onItem, note: t.note[0], description: t.description });
  await lead.act(lease, 'versions/1/approve');
  await emp.addVersion(lease, 1, t.note[1], `${t.file} 2.png`, await picture('2'));
  await emp.act(lease, 'versions/2/withdraw', { reason: t.withdraw });
  await emp.addVersion(lease, 2, t.note[2], `${t.file} 3.png`, await picture('3'));
  await mgr.act(lease, 'hold', { reason: t.hold });
  const form = await emp.document(t.form, 'e2e_forms', `${t.form}.png`, await picture('4'));
  await lead.act(form, 'versions/1/approve');
  const memo = await emp.document(t.memo, 'e2e_agreements', `${t.memo}.png`, await picture('5'), { ...onItem, confidentiality: 'restricted', audience: 'named', people: [apprId, outId] });
  await emp.document(t.evidence, 'e2e_evidence', `${t.evidence}.png`, await picture('6'), onItem);
  const policy = await emp.document(t.policy, 'e2e_forms', `${t.policy}.png`, await picture('7'));
  const draft = await emp.document(t.draft, 'e2e_agreements', `${t.draft}.png`, await picture('8'));
  for (const d of [policy, memo, lease]) {
    await emp.call('POST', '/api/routings', {
      subjectKind: 'document', subjectId: d.id, purpose: 'information', recipientIds: [outId], instructions: t.ask, priority: 'medium', dueDate: null, requiresAck: false, addAsMembers: false,
    });
  }
  const [old, gone] = [await emp.document(t.old, 'e2e_agreements', `${t.old}.png`, await picture('9')), await emp.document(t.gone, 'e2e_agreements', `${t.gone}.png`, await picture('10'))];
  for (const d of [old, gone]) {
    await mgr.act(d, 'archive', { reason: t.archive });
    psql(`UPDATE lawms.documents SET archived_at_utc = now() - interval '40 days' WHERE id = '${d.id}'`);
  }
  await mgr.call('DELETE', `/api/documents/${gone.id}`, { confirmReference: gone.reference, password: PASSWORD, reason: t.remove });
  return { lease, memo, draft, old, item, gone };
}

interface Device { name: string; viewport: { width: number; height: number }; phone: boolean; }
const DEVICES: readonly Device[] = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, phone: false },
  { name: 'fold', viewport: { width: 884, height: 1104 }, phone: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, phone: true },
];

async function open(browser: Browser, lang: Lang, email: string, d: Device): Promise<Page> {
  const ctx = await browser.newContext({ viewport: d.viewport, deviceScaleFactor: 2, ...(d.phone ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript((l) => localStorage.setItem('lawms.lang', l), lang);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('user-menu').or(page.getByTestId('nav-more')).first()).toBeVisible();
  return page;
}

async function action(page: Page, name: string): Promise<void> {
  const bar = page.getByTestId('document-actions');
  await expect(bar.locator('button').first()).toBeVisible();
  if (!(await bar.getByTestId(`action-${name}`).isVisible())) await bar.getByTestId('action-more').click();
  await page.getByTestId(`action-${name}`).click();
}

for (const lang of ['ar', 'en'] as const) {
  test(`document screens ${lang}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const t = TEXT[lang];
    psql('TRUNCATE lawms.documents, lawms.document_versions, lawms.document_people, lawms.document_activities, lawms.document_counters');
    psql('TRUNCATE lawms.work_items, lawms.work_item_people, lawms.work_item_counters, lawms.routings, lawms.pending_actions, lawms.notifications, lawms.deleted_records CASCADE');
    psql(`UPDATE lawms.users SET preferred_language = '${lang}' WHERE email LIKE 'dc.%'`);
    const [emp, lead, mgr] = await Promise.all([USERS.dcEmp, USERS.dcLead, USERS.dcMgr].map((u) => Client.signIn(u.email)));
    const picture = await pictures(browser, lang);

    const shot = async (page: Page, d: Device, name: string, full = false) => {
      await page.waitForTimeout(700);
      await expect(page.locator('body')).not.toContainText(/\b(documents|inbox|deleted)\.[a-z]+[A-Za-z._]*\b|errors\.(Document|Routing)/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}: no sideways scrolling`).toBeLessThanOrEqual(1);
      // The page scrolls inside the shell, so a taller window shows all of it.
      if (full) { await page.setViewportSize({ width: d.viewport.width, height: 2200 }); await page.waitForTimeout(400); }
      await page.screenshot({ path: `${out}/${lang}-${d.name}-${name}.png` });
      if (full) await page.setViewportSize(d.viewport);
    };
    const person = async (page: Page, testId: string, name: string) => {
      await page.getByTestId(testId).fill(name);
      await page.getByTestId('person-option').filter({ hasText: name }).first().click();
    };

    // ── before there is any document ──
    const as = new Map<Device, Page>();
    for (const d of DEVICES) {
      const page = await open(browser, lang, USERS.dcEmp.email, d);
      as.set(d, page);
      await page.goto('/documents');
      await expect(page.getByTestId('document-empty')).toBeVisible();
      await shot(page, d, '01-empty');
    }

    const data = await makeData(lang, emp, lead, mgr, picture);
    let draftVersions = 1;
    for (const d of DEVICES) {
      const page = as.get(d)!;
      await page.goto('/documents');
      await expect(page.getByTestId('document-row')).toHaveCount(6);
      await shot(page, d, '02-list');
      await page.getByTestId('document-filters').click();
      await shot(page, d, '03-list-filters');
      await page.goto('/documents');

      await page.getByTestId('new-document').click();
      await page.getByTestId('document-file-input').setInputFiles({ name: `${t.memo}.png`, mimeType: 'image/png', buffer: await picture('form') });
      await page.getByTestId('document-category').click();
      await page.getByRole('option').first().click();
      await page.getByTestId('document-record').fill(data.item.reference);
      await page.getByTestId('document-record-option').first().click();
      await page.getByTestId('document-level-restricted').click();
      await page.getByTestId('audience-named').check();
      await person(page, 'audience-people', t.person);
      await page.getByTestId('who-will-see').scrollIntoViewIfNeeded();
      await shot(page, d, '04-add-form', d.phone);

      if (!d.phone) {   // a phone has no side panel for documents: the page opens instead
        await page.goto('/documents');
        await page.getByTestId('document-row').filter({ hasText: t.lease }).getByRole('link').first().click();
        await expect(page.getByTestId('side-panel').getByTestId('version-row')).toHaveCount(3);
        await shot(page, d, '05-panel');
      }
      await page.goto(`/documents/${data.lease.reference}`);
      await expect(page.getByTestId('version-row')).toHaveCount(3);
      if (!d.phone) await expect(page.getByTestId('document-preview').locator('img')).toBeVisible();
      await shot(page, d, '06-page');
      await shot(page, d, '07-page-full', true);
      await page.getByTestId('document-versions').scrollIntoViewIfNeeded();
      await page.getByTestId('document-versions').evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await shot(page, d, '08-versions');

      await page.goto(`/documents/${data.draft.reference}`);
      await action(page, 'add_version');
      await page.getByTestId('document-file-input').setInputFiles({ name: `${t.draft} 2.png`, mimeType: 'image/png', buffer: await picture(`${d.name} mine`) });
      await page.getByTestId('version-note').fill(t.note[2]);
      await shot(page, d, '09-new-version');
      await lead.addVersion(data.draft, draftVersions++, t.note[0], `${t.draft}.png`, await picture(`${d.name} theirs`));
      await page.getByTestId('version-save').click();
      await expect(page.getByTestId('version-look')).toBeVisible();
      await shot(page, d, '10-version-outdated');
      await page.keyboard.press('Escape');

      await page.goto(`/documents/${data.memo.reference}`);
      await page.getByTestId('document-who').click();
      await expect(page.getByTestId('document-people')).toBeVisible();
      await shot(page, d, '11-who');
      await page.goto(`/documents/${data.memo.reference}`);
      await page.getByTestId('route-record').click();
      await person(page, 'rt-recipients', t.person);
      await expect(page.getByTestId('rt-add-members')).toBeVisible();
      await shot(page, d, '12-send');

      await page.goto(`/work-items/${data.item.reference}?tab=documents`);
      await expect(page.getByTestId('record-document')).toHaveCount(3);
      await shot(page, d, '13-work-item');
      await page.context().close();

      // ── the department manager ──
      const chief = await open(browser, lang, USERS.dcMgr.email, d);
      await chief.goto(`/documents/${data.draft.reference}`);
      await action(chief, 'place_hold');
      await chief.getByTestId('reason-input').fill(t.hold);
      await shot(chief, d, '14-hold');
      await chief.goto(`/documents/${data.old.reference}`);
      await action(chief, 'delete');
      await chief.getByTestId('delete-reason').fill(t.remove);
      await chief.getByTestId('delete-reference').fill(data.old.reference);
      await shot(chief, d, '15-delete');
      await chief.goto('/admin/deleted-records');
      await expect(chief.getByTestId('deleted-row').filter({ hasText: data.gone.reference })).toBeVisible();
      await shot(chief, d, '16-deleted-list');
      await chief.getByTestId('deleted-row').getByRole('button').first().click();
      await expect(chief.getByTestId('deleted-record')).toBeVisible();
      await shot(chief, d, '17-deleted-record');
      await chief.context().close();

      // ── someone who was sent documents ──
      const reader = await open(browser, lang, USERS.dcOut.email, d);
      await reader.goto('/inbox?tab=information');
      await expect(reader.getByTestId('inbox-row')).toHaveCount(3);
      await shot(reader, d, '18-inbox');
      await reader.getByTestId('inbox-row').filter({ hasText: t.memo }).getByTestId('inbox-row-link').or(reader.locator('a[data-testid="inbox-row"]').filter({ hasText: t.memo })).first().click();
      await expect(reader.getByTestId('rt-record')).toBeVisible();
      await shot(reader, d, '19-inbox-document');
      psql(`UPDATE lawms.routings SET status = 'received', acknowledged_at_utc = NULL, finished_at_utc = NULL, finished_by_id = NULL WHERE subject_id = '${data.memo.id}'`);
      await reader.context().close();
    }
    for (const c of [emp, lead, mgr]) await c.dispose();
  });
}
