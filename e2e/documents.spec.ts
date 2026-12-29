import { APIRequestContext, APIResponse, Browser, Locator, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 11: documents against the real API. The numbers in the titles are the cases of 11 06-frontend §4. */

const API = process.env['E2E_API'] ?? 'http://localhost:5180';
const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);
const referenceOf = (title: string) => psql(`SELECT reference FROM lawms.documents WHERE title = '${title}'`);
const count = (from: string) => Number(psql(`SELECT count(*) FROM lawms.${from}`));

/** A small valid PDF (one empty page); the text makes each file different. */
function pdf(text: string): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>'];
  let body = `%PDF-1.4\n% ${text}\n`;
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
const file = (name: string, text = name) => ({ name, mimeType: 'application/pdf', buffer: pdf(text) });

type Ref = { id: string; reference: string; version: number };
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
type DocumentBody = Partial<{
  linkKind: string; linkId: string; confidentiality: 'internal' | 'restricted'; audience: 'record' | 'named' | null; people: string[]; onlyMe: boolean; note: string;
}>;

class Client {
  private constructor(private readonly ctx: APIRequestContext, private readonly token: string, readonly id: string) {}

  static async signIn(email: string): Promise<Client> {
    const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { Origin: 'http://localhost:4200', 'X-LAWMS-CSRF': '1' } });
    const r = await ctx.post('/api/auth/login', { data: { email, password: PASSWORD } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return new Client(ctx, (await r.json()).accessToken, userId(email));
  }

  raw(method: Method, url: string, data?: unknown): Promise<APIResponse> {
    return this.ctx.fetch(url, { method, data, headers: { Authorization: `Bearer ${this.token}` } });
  }

  async call<T = unknown>(method: Method, url: string, data?: unknown): Promise<T> {
    const r = await this.raw(method, url, data);
    expect(r.ok(), `${method} ${url}: ${await r.text()}`).toBeTruthy();
    return (r.status() === 204 ? undefined : await r.json().catch(() => undefined)) as T;
  }

  item(title: string, confidentiality: 'internal' | 'restricted', memberIds: string[] = []): Promise<Ref> {
    return this.call<Ref>('POST', '/api/work-items', {
      title, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: this.id, memberIds, viewerIds: [], priority: 'medium',
      confidentiality, startDate: null, dueDate: null, onlyMe: confidentiality === 'restricted' && !memberIds.length,
    });
  }

  tryDocument(title: string, body: DocumentBody = {}, upload = file(`${title}.pdf`)): Promise<APIResponse> {
    return this.multipart('/api/documents', {
      data: JSON.stringify({ title, categoryId: lookup('document_categories', 'e2e_agreements'), confidentiality: 'internal', ...body }), file: upload,
    });
  }

  async document(title: string, body: DocumentBody = {}, upload = file(`${title}.pdf`)): Promise<Ref> {
    const r = await this.tryDocument(title, body, upload);
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json()) as Ref;
  }

  async addVersion(d: Ref, basedOn: number, name: string): Promise<void> {
    const r = await this.multipart(`/api/documents/${d.id}/versions`, { basedOn: String(basedOn), file: file(name) });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  async attach(itemId: string, name: string): Promise<void> {
    const r = await this.multipart(`/api/work-items/${itemId}/attachments`, { files: file(name) });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }

  private multipart(url: string, multipart: Record<string, string | ReturnType<typeof file>>): Promise<APIResponse> {
    return this.ctx.post(url, { headers: { Authorization: `Bearer ${this.token}` }, multipart });
  }
}

/** One signed-in page per person for the whole file: the API allows 5 sign-ins per account per minute. */
const pages = new Map<string, Page>();

async function as(browser: Browser, email: string): Promise<Page> {
  const known = pages.get(email);
  if (known) return known;
  const ctx = await browser.newContext({ locale: 'en-GB' });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  const page = await ctx.newPage();
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId('user-menu')).toBeVisible();
  pages.set(email, page);
  return page;
}

async function open(page: Page, reference: string): Promise<void> {
  await page.goto(`/documents/${reference}`);
  await expect(page.getByTestId('document-reference')).toHaveText(reference);
}

/** The page of a document that this person must not learn about: the same words as for one that does not exist. */
async function isHidden(page: Page, reference: string): Promise<void> {
  await page.goto(`/documents/${reference}`);
  await expect(page.getByTestId('document-error')).toContainText("doesn't exist or you don't have access");
  await expect(page.getByTestId('document-heading')).toHaveCount(0);
}

async function openList(page: Page, query = ''): Promise<void> {
  await page.goto(`/documents${query}`);
  await expect(page.getByTestId('document-row').or(page.getByTestId('document-empty')).first()).toBeVisible();
}

const row = (page: Page, title: string) => page.getByTestId('document-row').filter({ hasText: title });
const versionRow = (page: Page, number: number) => page.locator(`[data-testid="version-row"][data-number="${number}"]`);
const chips = (page: Page) => page.getByTestId('document-chips');

async function action(page: Page, name: string): Promise<void> {
  const bar = page.getByTestId('document-actions');
  await expect(bar.locator('button').first()).toBeVisible();
  if (!(await bar.getByTestId(`action-${name}`).isVisible())) await bar.getByTestId('action-more').click();
  await page.getByTestId(`action-${name}`).click();
}

async function giveReason(page: Page, reason: string): Promise<void> {
  await page.getByTestId('reason-input').fill(reason);
  await page.getByTestId('reason-confirm').click();
  await expect(page.getByTestId('reason-input')).toBeHidden();
}

async function choose(page: Page, testId: string, option: string): Promise<void> {
  await page.getByTestId(testId).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByRole('option')).toHaveCount(0);   // the list has closed, so the next click opens one again
}

async function pickPerson(scope: Page | Locator, testId: string, name: string): Promise<void> {
  await scope.getByTestId(testId).fill(name);
  const page = 'page' in scope ? scope.page() : scope;
  await page.getByTestId('person-option').filter({ hasText: name }).first().click();
}

async function chooseFile(page: Page, upload: ReturnType<typeof file>): Promise<void> {
  await page.getByTestId('document-file-input').setInputFiles(upload);
  await expect(page.getByTestId('document-file')).toContainText(upload.name);
}

async function newVersion(page: Page, upload: ReturnType<typeof file>, number: number): Promise<void> {
  await action(page, 'add_version');
  await expect(page.getByTestId('next-version')).toContainText(`This becomes version ${number}`);
  await chooseFile(page, upload);
  await page.getByTestId('version-save').click();
  await expect(page.getByTestId('version-save')).toBeHidden();
  await expect(page.getByTestId('document-version')).toHaveText(`Version ${number}`);
}

async function sendTo(page: Page, person: string): Promise<void> {
  await page.getByTestId('route-record').click();
  await expect(page.getByTestId('purpose-information')).toHaveAttribute('aria-checked', 'true');
  await pickPerson(page, 'rt-recipients', person);
}

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\b(documents|inbox|handovers|deleted|audit)\.[a-z]+[A-Za-z._]*\b|errors\.(Document|Routing)/);
}

test.use({ actionTimeout: 15_000 });

let emp: Client;
let lead: Client;
let mgr: Client;
let out: Client;
let apprId: string;
let namedId: string;

test.beforeAll(async () => {
  psql(`UPDATE lawms.users SET preferred_language = 'en' WHERE email LIKE 'dc.%'`);
  [emp, lead, mgr, out] = await Promise.all([USERS.dcEmp, USERS.dcLead, USERS.dcMgr, USERS.dcOut].map((u) => Client.signIn(u.email)));
  [apprId, namedId] = [USERS.dcAppr, USERS.dcNamed].map((u) => userId(u.email));
});

test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
  pages.clear();
  for (const c of [emp, lead, mgr, out]) await c?.dispose();
});

test('1. a document is added alone, found by search and category, previewed and downloaded', async ({ browser }) => {
  const a = await as(browser, USERS.dcEmp.email);
  await a.goto('/documents');
  await expect(a.getByTestId('document-empty-why')).toContainText('A document is a file the team must keep');
  await a.getByTestId('new-document').click();
  const form = a.getByTestId('side-panel');
  await chooseFile(a, file('Lease agreement branch 2.pdf'));
  await expect(form.getByTestId('document-title')).toHaveValue('Lease agreement branch 2');   // from the file name
  await form.getByTestId('document-title').fill('Lease of branch two');
  await choose(a, 'document-category', 'Agreements');
  await form.getByTestId('document-note').fill('First draft');
  // Without a link nothing is chosen for the person.
  await expect(form.getByTestId('document-save')).toBeDisabled();
  await form.getByTestId('document-level-internal').click();
  await expect(form.getByTestId('who-will-see')).toContainText('Everyone who reads documents');
  await form.getByTestId('document-save').click();
  await expect(a).toHaveURL(/\/documents\/DOC-\d{4}-\d{4,}$/);
  const reference = referenceOf('Lease of branch two');
  await expect(a.getByTestId('document-heading')).toHaveText('Lease of branch two');
  await expect(versionRow(a, 1)).toContainText('First draft');
  await emp.document('Court evidence list', { }, file('evidence.pdf'));
  psql(`UPDATE lawms.documents SET category_id = '${lookup('document_categories', 'e2e_evidence')}' WHERE title = 'Court evidence list'`);

  const b = await as(browser, USERS.dcOut.email);
  await openList(b);
  await expect(b.getByTestId('document-row')).toHaveCount(2);
  await expect(b.getByTestId('count-all')).toHaveText('2');
  await b.getByTestId('document-search').fill('branch 2.pdf');   // the name of the file
  await expect(b.getByTestId('document-row')).toHaveCount(1);
  await expect(row(b, 'Lease of branch two')).toBeVisible();
  await b.getByTestId('document-search').fill('');
  await expect(b.getByTestId('document-row')).toHaveCount(2);
  await choose(b, 'filter-category', 'Evidence');
  await expect(b.getByTestId('document-row')).toHaveCount(1);
  await expect(row(b, 'Court evidence list')).toBeVisible();
  await choose(b, 'filter-category', 'Agreements');
  await expect(row(b, 'Court evidence list')).toHaveCount(0);
  await row(b, 'Lease of branch two').getByRole('link').first().click();
  await expect(b.getByTestId('side-panel').getByTestId('document-reference')).toHaveText(reference);
  await expect(b.getByTestId('document-preview')).toHaveCount(0);   // not in the side panel
  await b.getByTestId('open-full').click();
  await expect(b.getByTestId('document-preview').locator('iframe')).toHaveAttribute('src', /^blob:/);
  await versionRow(b, 1).getByTestId('version-preview').click();
  await expect(b.locator('mat-dialog-container iframe')).toHaveAttribute('src', /^blob:/);
  await b.keyboard.press('Escape');
  const download = b.waitForEvent('download');
  await versionRow(b, 1).getByTestId('version-download').click();
  expect((await download).suggestedFilename()).toBe(`${reference} v1 - Lease agreement branch 2.pdf`);
  await noRawKeys(b);
});

test('2. a document added from a work item is in the section of the item and in the list', async ({ browser }) => {
  const item = await emp.item('Supply contract', 'internal');
  const a = await as(browser, USERS.dcEmp.email);
  await a.goto(`/work-items/${item.reference}?tab=documents`);
  await expect(a.getByTestId('record-documents')).toContainText('No documents here yet.');
  await a.getByTestId('record-new-document').click();
  const form = a.getByTestId('side-panel');
  await expect(form.getByTestId('document-record-picked')).toContainText(item.reference);
  await chooseFile(a, file('Signed supply contract.pdf'));
  await choose(a, 'document-category', 'Agreements');
  await expect(form.getByTestId('document-level-internal')).toHaveAttribute('aria-checked', 'true');   // as the item
  await form.getByTestId('document-save').click();
  await expect(a.getByTestId('document-link')).toContainText(item.reference);
  await a.goto(`/work-items/${item.reference}?tab=documents`);
  await expect(a.getByTestId('record-document')).toHaveCount(1);
  await expect(a.getByTestId('record-document')).toContainText('Signed supply contract');
  await openList(a);
  await expect(row(a, 'Signed supply contract')).toContainText(item.reference);
  await a.goto(`/work-items/${item.reference}?tab=history`);
  await expect(a.locator('body')).toContainText(referenceOf('Signed supply contract'));
  await noRawKeys(a);
});

test('3. version 2 is added, version 1 can still be opened, and the same file again is refused', async ({ browser }) => {
  const d = await emp.document('Framework agreement');
  const a = await as(browser, USERS.dcEmp.email);
  await open(a, d.reference);
  await newVersion(a, file('framework v2.pdf'), 2);
  await expect(versionRow(a, 2).getByTestId('version-current')).toBeVisible();
  await expect(a.getByTestId('version-row')).toHaveCount(2);
  await versionRow(a, 1).getByTestId('version-preview').click();
  await expect(a.locator('mat-dialog-container iframe')).toHaveAttribute('src', /^blob:/);
  await a.keyboard.press('Escape');
  await expect(a.locator('mat-dialog-container')).toHaveCount(0);
  const download = a.waitForEvent('download');
  await versionRow(a, 1).getByTestId('version-download').click();
  expect((await download).suggestedFilename()).toContain('v1 - Framework agreement.pdf');

  await action(a, 'add_version');
  await chooseFile(a, file('renamed copy.pdf', 'framework v2.pdf'));   // another name, the same content
  await a.getByTestId('version-save').click();
  await expect(a.getByTestId('version-error')).toHaveText('This file is identical to the current version.');
  await a.keyboard.press('Escape');
  await open(a, d.reference);
  await expect(a.getByTestId('version-row')).toHaveCount(2);
});

test('4. two people upload version 2: the second gets the message and keeps the file', async ({ browser }) => {
  const d = await emp.document('Shared draft');
  const [a, b] = [await as(browser, USERS.dcEmp.email), await as(browser, USERS.dcLead.email)];
  for (const page of [a, b]) {
    await open(page, d.reference);
    await action(page, 'add_version');
  }
  await chooseFile(b, file('from the second person.pdf'));
  await chooseFile(a, file('from the first person.pdf'));
  await a.getByTestId('version-save').click();
  await expect(a.getByTestId('document-version')).toHaveText('Version 2');

  await b.getByTestId('version-save').click();
  await expect(b.getByTestId('version-outdated')).toContainText('Test Employee added version 2 in the meantime.');
  await expect(b.getByTestId('document-file')).toContainText('from the second person.pdf');
  expect(count(`document_versions WHERE document_id = '${d.id}'`)).toBe(2);
  await b.getByTestId('version-look').click();
  await expect(b.locator('mat-dialog-container iframe')).toHaveAttribute('src', /^blob:/);
  await b.keyboard.press('Escape');
  await expect(b.locator('mat-dialog-container iframe')).toHaveCount(0);
  await expect(b.getByTestId('next-version')).toContainText('This becomes version 3');
  await b.getByTestId('version-save').click();
  await expect(b.getByTestId('document-version')).toHaveText('Version 3');
  await expect(versionRow(b, 3)).toContainText('from the second person.pdf');
  await expect(versionRow(b, 2)).toContainText('from the first person.pdf');
});

test('5. version 1 is approved, the uploader has no approve button, and version 2 starts without the mark', async ({ browser }) => {
  const d = await lead.document('Price annex');   // the uploader may approve the work of others
  const a = await as(browser, USERS.dcLead.email);
  await open(a, d.reference);
  await expect(versionRow(a, 1).getByTestId('version-download')).toBeVisible();
  await expect(a.getByTestId('version-approve')).toHaveCount(0);

  const c = await as(browser, USERS.dcAppr.email);
  await open(c, d.reference);
  await versionRow(c, 1).getByTestId('version-approve').click();
  await expect(versionRow(c, 1).getByTestId('version-approved')).toHaveText('Approved');
  await expect(versionRow(c, 1)).toContainText('Approved by Test Endorser');
  await expect(c.getByTestId('document-approval')).toHaveText('Approved');
  await expect(c.getByTestId('version-approve')).toHaveCount(0);

  await open(a, d.reference);
  await newVersion(a, file('price annex v2.pdf'), 2);
  await expect(a.getByTestId('document-approval')).toHaveText('Approved: version 1');
  await expect(versionRow(a, 2).getByTestId('version-approved')).toHaveCount(0);
  await expect(versionRow(a, 1).getByTestId('version-approved')).toBeVisible();
  await expect(a.getByTestId('version-approve')).toHaveCount(0);
  await openList(a);
  await expect(row(a, 'Price annex').getByTestId('document-approval')).toHaveText('Approved: version 1');
});

test('6. a document on a restricted work item is invisible in the list, search, inbox and by its address', async ({ browser }) => {
  const item = await emp.item('Merger talks', 'internal', [lead.id]);
  const d = await emp.document('Merger term sheet', { linkKind: 'work_item', linkId: item.id });
  await emp.call('POST', '/api/routings', {
    subjectKind: 'document', subjectId: d.id, purpose: 'information', recipientIds: [out.id], instructions: null, priority: null, dueDate: null, requiresAck: false, addAsMembers: false,
  });
  // While the item is internal the bystander has it everywhere.
  const b = await as(browser, USERS.dcOut.email);
  await b.goto('/inbox?tab=information');
  await expect(b.getByTestId('inbox-row').filter({ hasText: 'Merger term sheet' })).toBeVisible();
  await openList(b);
  const before = Number(await b.getByTestId('count-all').textContent());
  await expect(row(b, 'Merger term sheet')).toBeVisible();

  const { version } = await emp.call<Ref>('GET', `/api/work-items/${item.reference}`);
  await emp.call('PUT', `/api/work-items/${item.id}/confidentiality`, { confidentiality: 'restricted', reason: null, version, memberIds: null, onlyMe: false });

  await openList(b);
  await expect(b.getByTestId('count-all')).toHaveText(String(before - 1));
  await expect(row(b, 'Merger term sheet')).toHaveCount(0);
  for (const q of ['Merger term sheet', d.reference]) {
    await openList(b, `?q=${encodeURIComponent(q)}`);
    await expect(b.getByTestId('document-empty')).toHaveText('No documents match your search or filters.');
  }
  for (const tab of ['information', 'completed', 'received']) {
    await b.goto(`/inbox?tab=${tab}`);
    await expect(b.getByTestId('inbox-row').or(b.getByTestId('inbox-empty')).first()).toBeVisible();
    await expect(b.locator('body')).not.toContainText(d.reference);
    await expect(b.locator('body')).not.toContainText('Merger term sheet');
  }
  await isHidden(b, d.reference);
  await isHidden(b, 'DOC-2020-9999');
  expect((await out.raw('GET', `/api/documents/${d.reference}`)).status()).toBe(404);
  expect((await out.raw('GET', `/api/documents/${d.id}/versions/1/content`)).status()).toBe(404);

  // Its people still have it.
  const c = await as(browser, USERS.dcLead.email);
  await open(c, d.reference);
  await expect(c.getByTestId('document-who')).toContainText('Restricted');
});

test('7. a legal hold stops deleting the document and its archived work item, until it is released', async ({ browser }) => {
  const item = await mgr.item('Closed dispute', 'internal');
  const d = await mgr.document('Dispute evidence', { linkKind: 'work_item', linkId: item.id });
  const m = await as(browser, USERS.dcMgr.email);
  await open(m, d.reference);
  await action(m, 'place_hold');
  await giveReason(m, 'Needed as evidence in court.');
  await expect(chips(m).getByTestId('document-hold')).toHaveText('Legal hold');
  await expect(m.getByTestId('document-hold-line')).toContainText('Test Principal');
  await expect(m.getByTestId('document-hold-line')).toContainText('Needed as evidence in court.');
  await action(m, 'archive');
  await giveReason(m, 'The dispute has ended.');
  await expect(m.getByTestId('archived-banner')).toContainText('The dispute has ended.');
  // Both were archived long enough ago.
  psql(`UPDATE lawms.documents SET archived_at_utc = now() - interval '40 days' WHERE id = '${d.id}'`);
  psql(`UPDATE lawms.work_items SET status = 'closed', closed_at_utc = now() - interval '41 days', archived_at_utc = now() - interval '40 days', archived_by_id = '${mgr.id}',
    archive_reason = 'Old' WHERE id = '${item.id}'`);

  await open(m, d.reference);
  await action(m, 'delete');
  await expect(m.getByTestId('delete-blocked')).toContainText('Under legal hold');
  await expect(m.getByTestId('delete-blocked')).toContainText('Needed as evidence in court.');
  await expect(m.getByTestId('delete-confirm')).toBeDisabled();
  const refused = await mgr.raw('DELETE', `/api/documents/${d.id}`, { confirmReference: d.reference, password: PASSWORD, reason: 'Clean up' });
  expect([refused.status(), (await refused.json()).code]).toEqual([409, 'Document.OnHold']);

  const deleteItem = async () => {
    await m.goto(`/work-items/${item.reference}`);
    await m.getByTestId('banner-delete').click();
    await expect(m.getByTestId('delete-documents')).toContainText('1');
    await m.getByTestId('delete-reason').fill('Clean up');
    await m.getByTestId('delete-reference').fill(item.reference);
    await m.getByTestId('delete-password').fill(PASSWORD);
    await m.getByTestId('delete-confirm').click();
  };
  await deleteItem();
  await expect(m.locator('mat-dialog-container')).toContainText(d.reference);
  await expect(m.locator('mat-dialog-container [role="alert"]').last()).not.toContainText('Dispute evidence');
  expect([count(`documents WHERE id = '${d.id}'`), count(`work_items WHERE id = '${item.id}'`)]).toEqual([1, 1]);

  await open(m, d.reference);
  await action(m, 'release_hold');
  await giveReason(m, 'The court no longer needs it.');
  await expect(m.getByTestId('document-hold-line')).toHaveCount(0);
  await expect(chips(m).getByTestId('document-hold')).toHaveCount(0);
  await expect(m.getByTestId('document-activity')).toContainText('Test Principal released the legal hold');

  // Now the item goes, and its document with it.
  await deleteItem();
  await expect(m).toHaveURL(/\/work-items(\?|$)/);
  expect([count(`documents WHERE id = '${d.id}'`), count(`work_items WHERE id = '${item.id}'`)]).toEqual([0, 0]);
  await isHidden(m, d.reference);
  await m.goto('/admin/deleted-records');
  await m.getByTestId('deleted-row').filter({ hasText: d.reference }).getByRole('button', { name: d.reference }).click();
  await expect(m.getByTestId('deleted-record')).toContainText(item.reference);
  await noRawKeys(m);
});

test('8. a document is sent for information and the recipient marks it as read', async ({ browser }) => {
  const d = await emp.document('New leave policy');
  const a = await as(browser, USERS.dcEmp.email);
  await open(a, d.reference);
  await sendTo(a, 'Test Bystander');
  await expect(a.getByTestId('picked-state')).toHaveText('Has access');
  await a.getByTestId('rt-instructions').fill('Please read before Sunday.');
  await a.getByTestId('rt-send').click();
  const sent = a.getByTestId('document-sent-to').getByTestId('history-row');
  await expect(sent).toHaveCount(1);
  await expect(sent).toContainText('Test Bystander');
  await expect(sent).toContainText('Received');
  await expect(a.getByTestId('document-activity')).toContainText('Test Employee sent it');
  await emp.addVersion(d, 1, 'leave policy v2.pdf');

  const b = await as(browser, USERS.dcOut.email);
  await b.goto('/inbox?tab=information&kind=document');
  const line = b.getByTestId('inbox-row').filter({ hasText: 'New leave policy' });
  await expect(line).toContainText('Please read before Sunday.');
  // The button on the row; following the title link marks it as read too, which the next test covers.
  await line.getByTestId('row-mark_read').click();
  await expect(line).toHaveCount(0);
  await noRawKeys(b);
  await open(b, d.reference);
  await expect(b.getByTestId('document-reference')).toHaveText(d.reference);
  await expect(b.getByTestId('document-version')).toHaveText('Version 2');   // the current one, not the one that was sent

  await open(a, d.reference);
  await expect(sent).toContainText('Completed');

  // Restricted: whoever may change the people adds the recipient after a confirmation; anyone else is refused, by name.
  const secret = await emp.document('Salary review', { confidentiality: 'restricted', audience: 'named', people: [apprId] });
  await open(a, secret.reference);
  await sendTo(a, 'Test Captain');
  await expect(a.getByTestId('picked-state')).toHaveText('Will be able to open this document');
  await a.getByTestId('rt-send').click();
  await expect(a.getByText('Confirm giving them access, or remove them.')).toBeVisible();
  await a.getByTestId('rt-add-members').getByRole('checkbox').check();
  await a.getByTestId('rt-send').click();
  await expect(a.getByTestId('document-who')).toContainText('3 people');
  const c = await as(browser, USERS.dcAppr.email);
  await open(c, secret.reference);
  await sendTo(c, 'Test Bystander');
  await expect(c.getByTestId('rt-refused')).toContainText("Test Bystander: can't open this document and you can't add them");
  await c.getByTestId('rt-send').click();
  await expect(c.getByText("Remove the people who can't receive it.")).toBeVisible();
  await c.keyboard.press('Escape');
  await isHidden(b, secret.reference);
});

test('opening the document from the inbox marks the send as read', async ({ browser }) => {
  // No open page while the two are sent: one that counts between them can leave the first count in the server's cache for 30 seconds.
  const b = await as(browser, USERS.dcOut.email);
  await b.goto('about:blank');
  const [plain, ack] = [await emp.document('Travel guide'), await emp.document('Safety rules')];
  for (const [d, requiresAck] of [[plain, false], [ack, true]] as const) {
    await emp.call('POST', '/api/routings', {
      subjectKind: 'document', subjectId: d.id, purpose: 'information', recipientIds: [out.id], instructions: null, priority: 'medium', dueDate: null,
      requiresAck, addAsMembers: false,
    });
  }
  const status = (d: Ref) => psql(`SELECT status FROM lawms.routings WHERE subject_id = '${d.id}'`);

  const line = (title: string) => b.getByTestId('inbox-row').filter({ hasText: title });
  const follow = async (d: Ref, title: string) => {
    await b.goto('/inbox?tab=information&kind=document');
    await line(title).getByRole('link', { name: title }).click();
    await expect(b.getByTestId('document-reference')).toHaveText(d.reference);
  };
  await b.goto('/inbox?tab=information&kind=document');
  await expect(line('Travel guide')).toBeVisible();
  await expect(b.getByTestId('count-information')).toBeVisible();
  const before = Number(await b.getByTestId('count-information').textContent());

  await follow(plain, 'Travel guide');
  await expect.poll(() => status(plain)).toBe('completed');
  await follow(ack, 'Safety rules');   // acknowledgment was asked for: opening the document is not enough
  await b.goto('/inbox?tab=information&kind=document');
  await expect(line('Safety rules').getByTestId('row-acknowledge')).toBeVisible();
  await expect(line('Travel guide')).toHaveCount(0);
  await expect(b.getByTestId('count-information')).toHaveText(String(before - 1));
  expect(status(ack)).toBe('received');
  await noRawKeys(b);
});

test('9. a letter with a document is linked to a restricted work item, and the document follows it', async ({ browser }) => {
  const item = await emp.item('Regulator inquiry', 'restricted', [lead.id, apprId]);
  const letter = await emp.call<Ref>('POST', '/api/correspondence', {
    type: 'incoming', direction: 'received', subject: 'Inquiry letter', party: 'Regulator', partyReference: null, letterDate: psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date, 'YYYY-MM-DD')`),
    summary: null, responsibleId: emp.id, workItemId: null, taskId: null, replyToId: null, replyRequired: false, replyDueDate: null,
  });
  // Added on the page of the letter: the level is fixed, and it has to say who it is for.
  const a = await as(browser, USERS.dcEmp.email);
  await a.goto(`/correspondence/${letter.reference}`);
  await a.getByTestId('letter-documents-section').getByTestId('record-new-document').click();
  const form = a.getByTestId('side-panel');
  await expect(form.getByTestId('document-level-fixed')).toBeVisible();
  await chooseFile(a, file('Inquiry annex.pdf'));
  await choose(a, 'document-category', 'Evidence');
  await expect(form.getByTestId('document-save')).toBeDisabled();
  await form.getByTestId('audience-record').check();
  await expect(form.getByTestId('who-will-see')).toContainText('and the department manager');
  await form.getByTestId('document-save').click();
  await expect(a.getByTestId('document-link')).toContainText(letter.reference);
  const reference = referenceOf('Inquiry annex');

  const c = await as(browser, USERS.dcAppr.email);   // on the item, not on the letter
  await isHidden(c, reference);
  await a.goto(`/correspondence/${letter.reference}`);
  await expect(a.getByTestId('letter-actions').locator('button').first()).toBeVisible();
  if (!(await a.getByTestId('letter-actions').getByTestId('action-link').isVisible())) await a.getByTestId('action-more').click();
  await a.getByTestId('action-link').click();
  await a.getByTestId('link-item').fill(item.reference);
  await a.getByTestId('link-item-option').filter({ hasText: item.reference }).click();
  await a.getByTestId('link-save').click();
  await expect(a.getByTestId('letter-work-item')).toHaveText(item.reference);

  await open(c, reference);
  await expect(c.getByTestId('document-link')).toContainText(letter.reference);
  await c.goto(`/work-items/${item.reference}?tab=documents`);
  await expect(c.getByTestId('record-document')).toContainText('Inquiry annex');
  const b = await as(browser, USERS.dcOut.email);
  await isHidden(b, reference);
});

test('10. a document for two named people on a restricted item: a third member sees nothing of it, the manager opens it and that is recorded', async ({ browser }) => {
  const item = await emp.item('Board matter', 'restricted', [lead.id, apprId]);
  const c = await as(browser, USERS.dcAppr.email);
  await openList(c);
  const before = await c.getByTestId('count-all').textContent();

  const a = await as(browser, USERS.dcEmp.email);
  await a.goto(`/work-items/${item.reference}?tab=documents`);
  await a.getByTestId('record-new-document').click();
  const form = a.getByTestId('side-panel');
  await chooseFile(a, file('Board minutes.pdf'));
  await choose(a, 'document-category', 'Agreements');
  await expect(form.getByTestId('document-level-fixed')).toBeVisible();
  await form.getByTestId('audience-named').check();
  await pickPerson(form, 'audience-people', 'Test Captain');
  await expect(form.getByTestId('who-will-see')).toContainText('Only 2 named people, and the department manager');
  await form.getByTestId('document-save').click();
  await expect(a.getByTestId('document-who')).toContainText('2 people');
  const reference = referenceOf('Board minutes');
  const id = psql(`SELECT id FROM lawms.documents WHERE reference = '${reference}'`);
  await open(await as(browser, USERS.dcLead.email), reference);

  await c.goto(`/work-items/${item.reference}?tab=documents`);
  await expect(c.getByTestId('record-documents')).toContainText('No documents here yet.');
  await c.goto(`/work-items/${item.reference}?tab=history`);
  await expect(c.getByTestId('wi-heading')).toHaveText('Board matter');
  await expect(c.locator('body')).not.toContainText(reference);
  await expect(c.locator('body')).not.toContainText('Board minutes');
  await openList(c);
  await expect(c.getByTestId('count-all')).toHaveText(before!);
  await expect(row(c, 'Board minutes')).toHaveCount(0);
  for (const q of ['Board minutes', reference]) {
    await openList(c, `?q=${encodeURIComponent(q)}`);
    await expect(c.getByTestId('document-empty')).toBeVisible();
  }
  await isHidden(c, reference);

  // The manager is on neither list of people.
  const opened = `audit_logs WHERE entity_id = '${id}' AND user_id = '${mgr.id}' AND action = 'DocumentViewed'`;
  expect(count(opened)).toBe(0);
  const m = await as(browser, USERS.dcMgr.email);
  await open(m, reference);
  await m.getByTestId('document-who').click();
  await expect(m.getByTestId('document-people')).not.toContainText('Test Principal');
  await expect(m.getByTestId('document-people')).toContainText('and the department manager');
  await m.keyboard.press('Escape');
  await expect.poll(() => count(`${opened} AND module = 'Documents' AND description = 'Opened document ${reference} with full access.'`)).toBeGreaterThan(0);
  expect(count(`audit_logs WHERE entity_id = '${id}' AND description LIKE '%full access%' AND user_id <> '${mgr.id}'`)).toBe(0);
  expect(count(`audit_logs WHERE entity_id = '${id}' AND (description || coalesce(new_values::text, '')) LIKE '%Board minutes%'`)).toBe(0);
  await m.goto('/admin/audit');
  const audit = m.getByTestId('audit-row').filter({ hasText: `Opened document ${reference} with full access.` }).first();
  await expect(audit).toContainText('Documents');
  await noRawKeys(m);
});

test('11. a named person without documents.read opens it from the notice, sees no Documents menu and can change nothing', async ({ browser }) => {
  const n = await as(browser, USERS.dcNamed.email);
  await expect(n.locator('[data-testid="nav-link"][data-route="/overview"]')).toBeVisible();
  await expect(n.locator('[data-testid="nav-link"][data-route="/documents"]')).toHaveCount(0);

  const d = await emp.document('Settlement for the reader', { confidentiality: 'restricted', audience: 'named', people: [namedId] });
  await n.goto('/overview');
  await n.getByTestId('bell').click();
  const notice = n.getByTestId('bell-menu').locator('lawms-notification-row[data-type="document.person_added"]').filter({ hasText: d.reference });
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText('Settlement for the reader');
  await notice.getByTestId('notification').click();
  await expect(n).toHaveURL(new RegExp(`/documents/${d.reference}$`));
  await expect(n.getByTestId('document-heading')).toHaveText('Settlement for the reader');
  await expect(n.getByTestId('document-preview').locator('iframe')).toHaveAttribute('src', /^blob:/);
  await expect(versionRow(n, 1).getByTestId('version-download')).toBeVisible();

  await expect(n.locator('[data-testid="nav-link"][data-route="/documents"]')).toHaveCount(0);
  await expect(n.getByTestId('document-actions').locator('button')).toHaveCount(0);
  for (const a of ['approve', 'unapprove', 'withdraw']) await expect(n.getByTestId(`version-${a}`)).toHaveCount(0);
  await expect(n.getByTestId('document-sent-to')).toHaveCount(0);
  await n.goto('/documents');
  await expect(n).toHaveURL(/\/forbidden/);
  await n.goto('/documents/new');
  await expect(n).toHaveURL(/\/forbidden/);

  // The server refuses as well, whatever the page shows.
  const named = await Client.signIn(USERS.dcNamed.email);
  const { version } = await named.call<Ref>('GET', `/api/documents/${d.reference}`);
  const answers = await Promise.all([
    named.raw('PUT', `/api/documents/${d.id}`, { title: 'Changed', categoryId: lookup('document_categories', 'e2e_forms'), description: null, version }),
    named.raw('PUT', `/api/documents/${d.id}/people`, { audience: 'named', people: [namedId], reason: 'x y', version }),
    named.raw('POST', `/api/documents/${d.id}/versions/1/approve`, { version }), named.raw('POST', `/api/documents/${d.id}/archive`, { reason: 'No need', version }),
    named.raw('GET', '/api/documents'), named.raw('GET', '/api/documents/DOC-2020-9999'),
  ]);
  expect(answers.map((r) => r.status())).toEqual([403, 403, 403, 403, 403, 403]);
  await named.dispose();
});

test('12. a person denied documents.read cannot be named, and a supervisor who is not assigned gets 404', async ({ browser }) => {
  await mgr.call('POST', `/api/users/${namedId}/permissions/overrides`, { permission: 'documents.read', isGranted: false, reason: 'E2E denial', expiresAt: null });
  try {
    const a = await as(browser, USERS.dcEmp.email);
    await openList(a);
    await a.getByTestId('new-document').click();
    const form = a.getByTestId('side-panel');
    await chooseFile(a, file('Denied reader.pdf'));
    await form.getByTestId('document-level-restricted').click();
    await form.getByTestId('audience-people').fill('Test Reader');
    const option = a.getByTestId('person-option').filter({ hasText: 'Test Reader' });
    await expect(option.getByTestId('person-blocked')).toBeVisible();   // says that, not why
    await expect(option).toBeDisabled();
    await a.keyboard.press('Escape');

    const refused = await emp.tryDocument('For the denied', { confidentiality: 'restricted', audience: 'named', people: [namedId] });
    expect([refused.status(), (await refused.json()).code]).toEqual([400, 'Document.PersonNotAllowed']);
    // The denial also ends the access they had (case 11).
    expect(count(`document_people p JOIN lawms.documents d ON d.id = p.document_id WHERE d.title = 'Settlement for the reader' AND p.user_id = '${namedId}'`)).toBe(1);
    const denied = await Client.signIn(USERS.dcNamed.email);
    expect((await denied.raw('GET', `/api/documents/${referenceOf('Settlement for the reader')}`)).status()).toBe(403);
    await denied.dispose();
  } finally {
    const [override] = await mgr.call<{ id: string }[]>('GET', `/api/users/${namedId}/permissions/overrides`);
    await mgr.call('DELETE', `/api/users/${namedId}/permissions/overrides/${override.id}`);
  }

  const { reference } = await emp.document('Not for the supervisor', { confidentiality: 'restricted', audience: 'named', onlyMe: true });
  const s = await as(browser, USERS.dcLead.email);
  await isHidden(s, reference);
  expect((await lead.raw('GET', `/api/documents/${reference}`)).status()).toBe(404);
});

test('13. a restricted document without people is refused, and "only me" works', async ({ browser }) => {
  const a = await as(browser, USERS.dcEmp.email);
  await openList(a);
  await a.getByTestId('new-document').click();
  const form = a.getByTestId('side-panel');
  await chooseFile(a, file('Private note.pdf'));
  await choose(a, 'document-category', 'Forms');
  await form.getByTestId('document-level-restricted').click();
  await expect(form.getByTestId('audience-people')).toBeVisible();
  await expect(form.getByTestId('document-save')).toBeDisabled();
  await expect(form.getByTestId('who-will-see')).toHaveCount(0);
  // The server does not take it either, and leaves nothing behind.
  const before = count('documents');
  const r = await emp.tryDocument('Nobody named', { confidentiality: 'restricted', audience: 'named', people: [], onlyMe: false });
  expect([r.status(), (await r.json()).code]).toEqual([400, 'Document.PeopleRequired']);
  expect(count('documents')).toBe(before);

  await form.getByTestId('audience-only-me').check();
  await expect(form.getByTestId('who-will-see')).toContainText('Only you, and the department manager');
  await form.getByTestId('document-save').click();
  await expect(a.getByTestId('document-who')).toContainText('1 person');
  const reference = referenceOf('Private note');
  await isHidden(await as(browser, USERS.dcLead.email), reference);
});

test('14. withdrawing version 2 makes version 1 current again, and a reader cannot open version 2', async ({ browser }) => {
  const d = await emp.document('Tender conditions');
  await emp.addVersion(d, 1, 'wrong tender.pdf');
  const b = await as(browser, USERS.dcOut.email);
  await open(b, d.reference);
  await expect(versionRow(b, 2).getByTestId('version-download')).toBeVisible();
  await expect(b.getByTestId('version-withdraw')).toHaveCount(0);

  const a = await as(browser, USERS.dcEmp.email);
  await open(a, d.reference);
  await versionRow(a, 2).getByTestId('version-withdraw').click();
  await giveReason(a, 'The wrong file.');
  await expect(a.getByTestId('document-version')).toHaveText('Version 1');
  await expect(versionRow(a, 1).getByTestId('version-current')).toBeVisible();

  await open(b, d.reference);
  await expect(b.getByTestId('document-version')).toHaveText('Version 1');
  await expect(versionRow(b, 2).getByTestId('version-withdrawn')).toBeVisible();
  await expect(versionRow(b, 2).getByTestId('version-withdrawn-by')).toContainText('Withdrawn by Test Employee');
  await expect(versionRow(b, 2).getByTestId('version-withdrawn-by')).toContainText('The wrong file.');
  await expect(versionRow(b, 2)).not.toContainText('wrong tender.pdf');
  for (const x of ['preview', 'download']) await expect(versionRow(b, 2).getByTestId(`version-${x}`)).toHaveCount(0);
  expect((await out.raw('GET', `/api/documents/${d.id}/versions/2/content`)).ok()).toBe(false);
  // The number is not used again.
  await open(a, d.reference);
  await newVersion(a, file('right tender.pdf'), 3);
});

test('15. an attachment is saved as a document, and the document still opens after the attachment is removed', async ({ browser }) => {
  const item = await emp.item('Office lease', 'internal');
  await emp.attach(item.id, 'Signed lease.pdf');
  const a = await as(browser, USERS.dcEmp.email);
  await a.goto(`/work-items/${item.reference}?tab=files`);
  const attachment = a.getByTestId('file-row').filter({ hasText: 'Signed lease.pdf' });
  await attachment.getByTestId('file-more').click();
  await a.getByTestId('file-save-as-document').click();
  const form = a.getByTestId('side-panel');
  await expect(form.getByTestId('document-source')).toContainText('Signed lease.pdf');
  await expect(form.getByTestId('document-title')).toHaveValue('Signed lease');
  await expect(form.getByTestId('document-record-picked')).toContainText(item.reference);
  await choose(a, 'document-category', 'Agreements');
  await form.getByTestId('document-save').click();
  await expect(a.getByTestId('document-heading')).toHaveText('Signed lease');
  const reference = referenceOf('Signed lease');

  await a.goto(`/work-items/${item.reference}?tab=files`);
  await attachment.getByTestId('file-more').click();
  await a.getByRole('menuitem', { name: 'Remove' }).click();
  await giveReason(a, 'Kept as a document.');
  await expect(attachment).toHaveCount(0);
  // The copy has a stored file of its own, so the purge of removed attachments does not touch it.
  const keys = psql(`SELECT (SELECT storage_key FROM lawms.document_versions v JOIN lawms.documents d ON d.id = v.document_id WHERE d.reference = '${reference}')
    = (SELECT storage_key FROM lawms.work_item_attachments WHERE work_item_id = '${item.id}')`);
  expect(keys).toBe('f');
  await open(a, reference);
  await expect(a.getByTestId('document-preview').locator('iframe')).toHaveAttribute('src', /^blob:/);
  const download = a.waitForEvent('download');
  await versionRow(a, 1).getByTestId('version-download').click();
  expect((await download).suggestedFilename()).toBe(`${reference} v1 - Signed lease.pdf`);
});

test('16. a version uploaded by the department manager is approved at once, with no approve button to press', async ({ browser }) => {
  const d = await emp.document('Service order');
  const m = await as(browser, USERS.dcMgr.email);
  await open(m, d.reference);
  await expect(versionRow(m, 1).getByTestId('version-approve')).toBeVisible();
  await newVersion(m, file('service order v2.pdf'), 2);
  await expect(m.getByTestId('document-approval')).toHaveText('Approved by default');
  await expect(versionRow(m, 2).getByTestId('version-approved')).toHaveText('Approved by default');
  await expect(versionRow(m, 2).getByTestId('version-approve')).toHaveCount(0);
  await expect(m.getByTestId('document-activity')).toContainText('approved by default');
  await openList(m);
  await expect(row(m, 'Service order').getByTestId('document-approval')).toBeVisible();
});

test('the other changes: details, link to a report, level and people', async ({ browser }) => {
  const template = await mgr.call<{ id: string }>('POST', '/api/report-templates', {
    nameEn: `E2E document memo ${Date.now()}`, nameAr: `مذكرة مستندات ${Date.now()}`, description: null, reportTypeId: lookup('report_types', 'e2e_memo'), requiredAttachments: [],
    sections: [{ key: 'summary', titleEn: 'Summary', titleAr: 'الملخص', kind: 'text', isRequired: false, guidance: null, defaultText: null }], steps: [], version: null,
  });
  const report = await emp.call<Ref>('POST', '/api/reports', {
    templateId: template.id, title: 'Lease memo', addressedTo: null, workItemId: null, taskId: null, level: null, dueDate: null, contributorIds: [], confirmAddToWorkItem: false,
  });
  const d = await emp.document('Loose paper');
  const a = await as(browser, USERS.dcEmp.email);
  await open(a, d.reference);
  await action(a, 'edit');
  await a.getByTestId('edit-title').fill('Loose paper, sorted');
  await choose(a, 'edit-category', 'Forms');
  await a.getByTestId('edit-description').fill('Found in the archive room.');
  await a.getByTestId('edit-save').click();
  await expect(a.getByTestId('document-heading')).toHaveText('Loose paper, sorted');
  await expect(a.getByTestId('document-description')).toHaveText('Found in the archive room.');
  await expect(chips(a)).toContainText('Forms');

  await action(a, 'link');
  await choose(a, 'link-record-kind', 'Report');
  await a.getByTestId('link-record').fill(report.reference);
  await a.getByTestId('link-record-option').filter({ hasText: report.reference }).click();
  await a.getByTestId('link-save').click();
  await expect(a.getByTestId('document-link')).toContainText(report.reference);
  await a.goto(`/reports/${report.reference}`);
  await expect(a.getByTestId('report-documents-section').getByTestId('record-document')).toContainText('Loose paper, sorted');
  await expect(a.getByTestId('report-documents-section').getByTestId('record-new-document')).toBeVisible();

  await open(a, d.reference);
  await action(a, 'change_level');
  await a.getByTestId('audience-named').check();
  await expect(a.getByTestId('level-save')).toBeDisabled();
  await pickPerson(a, 'audience-people', 'Test Captain');
  await a.getByTestId('level-save').click();
  await expect(a.getByTestId('document-who')).toContainText('2 people');
  const b = await as(browser, USERS.dcOut.email);
  await isHidden(b, d.reference);
  await action(a, 'change_people');
  await pickPerson(a, 'audience-people', 'Test Bystander');
  await a.getByTestId('people-save').click();
  await expect(a.getByTestId('document-who')).toContainText('3 people');
  await open(b, d.reference);
  await action(a, 'change_level');
  await a.getByTestId('level-reason').fill('No longer private.');
  await a.getByTestId('level-save').click();
  await expect(a.getByTestId('document-who')).toHaveCount(0);
  await expect(a.getByTestId('document-activity')).toContainText('Test Employee changed the level to');
  await noRawKeys(a);
});

test('a restricted document whose people have all left is handed over by its reference', async ({ browser }) => {
  const d = await out.document('Left behind', { confidentiality: 'restricted', audience: 'named', onlyMe: true });
  const s = await as(browser, USERS.dcLead.email);
  psql(`UPDATE lawms.users SET is_active = false WHERE id = '${out.id}'`);
  try {
    await s.goto('/overview');
    await s.locator('[data-testid="nav-link"][data-route="/handovers"]').click();
    const line = s.getByTestId('handover-row').filter({ hasText: d.reference });
    await expect(line).toContainText('Document');
    await expect(line).toContainText('Test Bystander left');
    await expect(s.locator('body')).not.toContainText('Left behind');
    await line.getByTestId('handover-open').click();
    await pickPerson(s, 'handover-owner', 'Test Employee');
    await s.getByTestId('handover-reason').fill('The person has left.');
    await s.getByTestId('handover-save').click();
    await expect(line).toHaveCount(0);
    await noRawKeys(s);
  } finally {
    psql(`UPDATE lawms.users SET is_active = true WHERE id = '${out.id}'`);
  }
  await isHidden(s, d.reference);
  const a = await as(browser, USERS.dcEmp.email);
  await open(a, d.reference);
  await expect(a.getByTestId('document-who')).toContainText('2 people');
});
