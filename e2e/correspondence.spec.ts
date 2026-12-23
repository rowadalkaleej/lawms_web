import { APIRequestContext, Browser, Locator, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 10: register, reply, approve, send, confidentiality, forwarding, linking and follow-up against the real API (10 06-frontend §8). */

const API = process.env['E2E_API'] ?? 'http://localhost:5180';

const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);
const day = (offset: number) => psql(`SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + ${offset}, 'YYYY-MM-DD')`);

/** A small valid PDF (one empty page) with a correct cross-reference table. */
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
const PDF = tinyPdf();

type Ref = { id: string; reference: string; version: number };
type LetterBody = Partial<{
  type: string; direction: string; party: string; responsibleId: string | null; workItemId: string | null; replyToId: string | null; replyDueDate: string | null;
}>;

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

  letter(subject: string, body: LetterBody = {}): Promise<Ref> {
    const type = body.type ?? 'incoming';
    return this.call<Ref>('POST', '/api/correspondence', {
      type, direction: type === 'outgoing' ? 'sent' : 'received', subject, party: 'Ministry of Commerce', partyReference: null, letterDate: day(0), summary: null,
      responsibleId: null, workItemId: null, taskId: null, replyToId: null, replyRequired: !!body.replyDueDate, replyDueDate: null, ...body,
    });
  }

  async upload(letterId: string): Promise<void> {
    const r = await this.ctx.post(`/api/correspondence/${letterId}/attachments`, {
      headers: { Authorization: `Bearer ${this.token}` }, multipart: { files: { name: 'letter.pdf', mimeType: 'application/pdf', buffer: PDF } },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }

  item(title: string, confidentiality: string, memberIds: string[] = []): Promise<Ref> {
    return this.call<Ref>('POST', '/api/work-items', {
      title, description: null, categoryId: lookup('work_item_categories', 'e2e_contract'), ownerId: userId(USERS.coReg.email), memberIds, viewerIds: [], priority: 'medium',
      confidentiality, startDate: null, dueDate: null, onlyMe: !memberIds.length,
    });
  }

  /** Puts a letter through approval: `approver` approves what this person submits. */
  async approved(letter: Ref, approver: Client): Promise<void> {
    await this.upload(letter.id);
    const { version } = await this.call<{ version: number }>('GET', `/api/correspondence/${letter.reference}`);
    const submitted = await this.call<{ version: number }>('POST', `/api/correspondence/${letter.id}/submit`, { approverId: apprId, version });
    await approver.call('POST', `/api/correspondence/${letter.id}/decide`, { decision: 'approve', note: null, version: submitted.version });
  }

  async dispose(): Promise<void> { await this.ctx.dispose(); }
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

async function pickPerson(scope: Page | Locator, testId: string, search: string): Promise<void> {
  const input = scope.getByTestId(testId);
  await input.fill(search);
  const page = 'page' in scope ? scope.page() : scope;
  await page.getByTestId('person-option').filter({ hasText: search }).first().click();
}

async function pickItem(page: Page, testId: string, reference: string): Promise<void> {
  await page.getByTestId(testId).fill(reference);
  await page.getByTestId(`${testId}-option`).filter({ hasText: reference }).click();
}

async function open(page: Page, reference: string): Promise<void> {
  await page.goto(`/correspondence/${reference}`);
  await expect(page.getByTestId('letter-reference')).toHaveText(reference);
}

async function action(page: Page, name: string): Promise<void> {
  const bar = page.getByTestId('letter-actions');
  await expect(bar.locator('button').first()).toBeVisible();
  if (!(await bar.getByTestId(`action-${name}`).isVisible())) await page.getByTestId('action-more').click();
  await page.getByTestId(`action-${name}`).click();
}

const status = (page: Page) => page.locator('header lawms-letter-status');

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\bcorrespondence\.[a-z]+[A-Za-z._]*\b|errors\.Correspondence/);
}

test.use({ actionTimeout: 15_000 });
test.setTimeout(120_000);

let reg: Client;
let resp: Client;
let appr: Client;
let respId: string;
let apprId: string;

test.beforeAll(async () => {
  psql(`UPDATE lawms.users SET preferred_language = 'en' WHERE email LIKE 'co.%'`);
  reg = await Client.signIn(USERS.coReg.email);
  resp = await Client.signIn(USERS.coResp.email);
  appr = await Client.signIn(USERS.coAppr.email);
  respId = userId(USERS.coResp.email);
  apprId = userId(USERS.coAppr.email);
});

test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
  pages.clear();
  await reg?.dispose();
  await resp?.dispose();
  await appr?.dispose();
});

test('a letter is registered, answered, approved, returned once, sent and closed', async ({ browser }) => {
  // Register with a file and a reply date.
  const a = await as(browser, USERS.coReg.email);
  await a.goto('/correspondence');
  await a.getByTestId('new-letter').click();
  const form = a.getByTestId('side-panel');
  await form.getByTestId('letter-type-incoming').click();
  await form.getByTestId('letter-subject').fill('Licence renewal request');
  await form.getByTestId('letter-party').fill('City council');
  await form.getByTestId('letter-party-ref').fill('CC/77');
  await pickPerson(form, 'letter-responsible', 'Responder');
  if (!(await form.getByTestId('letter-reply-required').isChecked())) await form.getByTestId('letter-reply-required').check();
  await form.getByTestId('letter-reply-due').fill(day(5));
  await form.getByTestId('letter-file-input').setInputFiles({ name: 'request.pdf', mimeType: 'application/pdf', buffer: PDF });
  await noRawKeys(a);
  await form.getByTestId('letter-save').click();
  await expect(a.getByTestId('letter-reference').first()).toHaveText(/^COR-\d{4}-\d{4,}$/);
  const reference = (await a.getByTestId('letter-reference').first().textContent())!.trim();

  // The responsible person finds it under "Needs our reply" and replies.
  const b = await as(browser, USERS.coResp.email);
  await b.goto('/correspondence?tab=reply');
  await expect(b.getByTestId('count-reply')).toBeVisible();
  await b.getByTestId('letter-row').filter({ hasText: 'Licence renewal request' }).getByRole('link').first().click();
  await expect(b.getByTestId('side-panel').getByTestId('letter-heading')).toHaveText('Licence renewal request');
  await b.getByTestId('side-panel').getByTestId('open-full').click();
  await expect(b).toHaveURL(new RegExp(`/correspondence/${reference}$`));
  await expect(b.getByTestId('letter-preview')).toBeVisible();
  await expect(b.getByTestId('letter-next')).toContainText('Reply due');
  await action(b, 'reply');
  await expect(b.getByTestId('reply-to')).toContainText(reference);
  await expect(b.getByTestId('letter-party')).toHaveValue('City council');
  await b.getByTestId('letter-file-input').setInputFiles({ name: 'answer.pdf', mimeType: 'application/pdf', buffer: PDF });
  await b.getByTestId('letter-save').click();
  const replyRef = b.getByTestId('letter-reference').filter({ hasNotText: reference });
  await expect(replyRef).toHaveText(/^COR-/);
  const reply = (await replyRef.textContent())!.trim();
  await open(b, reply);
  await expect(status(b)).toHaveText('Draft');
  await expect(b.getByTestId('letter-thread').locator('li')).toHaveCount(2);

  await action(b, 'submit');
  await b.getByTestId('letter-approver').click();
  await b.getByRole('option', { name: /Authorizer/ }).click();
  await b.getByTestId('submit-confirm').click();
  await expect(status(b)).toHaveText('In approval');

  // The approver returns it with a note, then approves the second round.
  const c = await as(browser, USERS.coAppr.email);
  await open(c, reply);
  await expect(c.getByTestId('decide-bar')).toBeVisible();
  await noRawKeys(c);
  await c.getByTestId('bar-return').click();
  await expect(c.getByTestId('decide-confirm')).toBeDisabled();
  await c.getByTestId('decide-note').fill('Mention the fee.');
  await c.getByTestId('decide-confirm').click();
  // Returned: the letter is no longer theirs, so its page closes.
  await expect(c).toHaveURL(/\/correspondence$/);
  await expect(c.locator('body')).toContainText(`no longer assigned to ${reply}`);

  await open(b, reply);
  await expect(b.getByTestId('return-note')).toContainText('Mention the fee.');
  await action(b, 'submit');
  await b.getByTestId('letter-approver').click();
  await b.getByRole('option', { name: /Authorizer/ }).click();
  await b.getByTestId('submit-confirm').click();
  await expect(status(b)).toHaveText('In approval');

  await open(c, reply);
  await c.getByTestId('bar-approve').click();
  await c.getByTestId('decide-confirm').click();
  await expect(status(c)).toHaveText('Approved');

  // Sent as the final answer: the original is answered and can be closed without a reason.
  await open(b, reply);
  await action(b, 'mark_sent');
  await expect(b.getByTestId('final-answer')).toBeChecked();
  await b.getByTestId('sent-confirm').click();
  await expect(status(b)).toHaveText('Sent');
  await b.getByTestId('thread-letter').click();
  await expect(b.getByTestId('letter-reference')).toHaveText(reference);
  await expect(status(b)).toHaveText('Answered');
  await action(b, 'close');
  await b.getByTestId('reason-confirm').or(b.locator('mat-dialog-container button.mat-mdc-unelevated-button')).first().click();
  await expect(status(b)).toHaveText('Closed');
  await expect(b.getByTestId('letter-activity')).toContainText('Answered by');
  await noRawKeys(b);
});

test('a refused file is named; the letter is saved anyway', async ({ browser }) => {
  const a = await as(browser, USERS.coReg.email);
  await a.goto('/correspondence/new?type=incoming');
  await a.getByTestId('letter-subject').fill('Letter with a bad file');
  await a.getByTestId('letter-party').fill('City council');
  await a.getByTestId('letter-file-input').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 not a pdf') });
  await a.getByTestId('letter-save').click();
  await expect(a.getByTestId('files-failed')).toBeVisible();
  await expect(a.getByTestId('letter-files').locator('li')).toHaveAttribute('data-state', 'failed');
  await a.getByTestId('letter-open').click();
  await expect(a.getByTestId('letter-heading')).toHaveText('Letter with a bad file');
  await noRawKeys(a);
});

test('a letter is not saved while its work item is unknown, and an answer to our letter is linked to it', async ({ browser }) => {
  const item = await reg.item('Matter with its own letters', 'restricted');
  const a = await as(browser, USERS.coReg.email);
  // The work item can't be loaded: saving would register the letter without it, open to everyone.
  await a.route(`**/api/work-items/${item.reference}`, (r) => r.abort());
  await a.goto(`/correspondence/new?type=incoming&workItem=${item.reference}`);
  await a.getByTestId('letter-subject').fill('Letter about a private matter');
  await a.getByTestId('letter-party').fill('City council');
  await expect(a.getByTestId('create-error')).toBeVisible();
  await expect(a.getByTestId('letter-save')).toBeDisabled();
  await a.unroute(`**/api/work-items/${item.reference}`);

  // Typed but not picked from the list.
  await a.goto('/correspondence/new?type=incoming');
  await a.getByTestId('letter-subject').fill('Letter about a private matter');
  await a.getByTestId('letter-party').fill('City council');
  await expect(a.getByTestId('letter-save')).toBeEnabled();
  await a.getByTestId('letter-item').fill(item.reference);
  await expect(a.getByTestId('letter-item-unpicked')).toBeVisible();
  await expect(a.getByTestId('letter-save')).toBeDisabled();
  await a.getByTestId('letter-item-option').first().click();
  await expect(a.getByTestId('letter-save')).toBeEnabled();

  // Our letter went out; what comes back is registered from it.
  const ours = await reg.letter('Question to finance', { type: 'internal', direction: 'sent' });
  await reg.approved(ours, appr);
  await open(a, ours.reference);
  await action(a, 'mark_sent');
  await a.getByTestId('sent-confirm').click();
  await expect(status(a)).toHaveText('Sent');
  await action(a, 'reply');
  await expect(a.getByTestId('reply-to')).toContainText(ours.reference);
  await a.getByTestId('letter-save').click();
  await expect(a.getByTestId('letter-heading')).toHaveText('Reply: Question to finance');
  await expect(status(a)).toHaveText('Registered');
  await expect(a.getByTestId('letter-thread')).toContainText(ours.reference);
  await noRawKeys(a);
});

test('closing a letter that still needs a reply asks for a reason', async ({ browser }) => {
  const l = await resp.letter('Survey invitation', { replyDueDate: day(3) });
  const b = await as(browser, USERS.coResp.email);
  await open(b, l.reference);
  await action(b, 'close');
  await expect(b.getByTestId('reason-confirm')).toBeDisabled();
  await b.getByTestId('reason-input').fill('Answered by phone.');
  await b.getByTestId('reason-confirm').click();
  await expect(status(b)).toHaveText('Closed');
  await expect(b.locator('.banner')).toContainText('Answered by phone.');
});

test('a letter on a restricted work item does not exist for people outside it', async ({ browser }) => {
  const item = await reg.item('Settlement talks', 'restricted', [respId]);
  const l = await reg.letter('Settlement offer', { workItemId: item.id, responsibleId: respId, replyDueDate: day(2) });
  const plain = await reg.letter('Office move notice', { replyDueDate: day(2), responsibleId: userId(USERS.coOut.email) });

  const out = await as(browser, USERS.coOut.email);
  await out.goto('/correspondence?tab=all');
  await expect(out.getByTestId('letter-row').filter({ hasText: 'Office move notice' })).toBeVisible();
  await expect(out.getByTestId('letter-row').filter({ hasText: 'Settlement offer' })).toHaveCount(0);
  await out.getByTestId('letter-search').fill(l.reference);
  await expect(out.getByTestId('letter-empty')).toBeVisible();
  await out.goto(`/correspondence/${l.reference}`);
  await expect(out.getByTestId('letter-error')).toBeVisible();
  await expect(out.locator('body')).not.toContainText('Settlement offer');
  await noRawKeys(out);
  await out.goto('/calendar');
  await expect(out.getByText(`Reply to ${plain.reference}`)).toBeVisible();
  await expect(out.locator('body')).not.toContainText(l.reference);
  await out.goto('/inbox?tab=pending');
  await expect(out.getByTestId('inbox-row').or(out.locator('.empty')).first()).toBeVisible();
  await expect(out.locator('body')).not.toContainText('Settlement offer');

  // The responsible person sees it in the calendar and on the work item.
  const b = await as(browser, USERS.coResp.email);
  await b.goto('/calendar');
  await expect(b.getByText(`Reply to ${l.reference}`)).toBeVisible();
  await b.goto(`/work-items/${item.reference}`);
  await b.getByTestId('detail-tab-correspondence').click();
  await expect(b.getByTestId('record-letters')).toContainText('Settlement offer');
});

test('a letter is forwarded for a response and answered from the inbox', async ({ browser }) => {
  const l = await resp.letter('Tender clarification');
  const b = await as(browser, USERS.coResp.email);
  await open(b, l.reference);
  await b.getByTestId('route-record').click();
  const dlg = b.getByRole('dialog');
  await dlg.getByTestId('purpose-response').click();
  await pickPerson(dlg, 'rt-recipients', 'Registrar');
  await dlg.getByTestId('rt-instructions').fill('Is the closing date fixed?');
  // Forwarding gives access: the sender confirms who gets it.
  const add = dlg.getByTestId('rt-add-members');
  await expect(add).toContainText('Test Registrar');
  await add.locator('input').check();
  await dlg.getByTestId('rt-send').click();
  await expect(dlg).toBeHidden();
  await expect(b.getByTestId('letter-routings').getByTestId('history-row')).toHaveCount(1);
  await expect(b.getByTestId('letter-activity')).toContainText('forwarded it');

  const a = await as(browser, USERS.coReg.email);
  await a.goto('/inbox?tab=pending');
  await a.getByTestId('inbox-row').filter({ hasText: 'Tender clarification' }).getByTestId('inbox-row-link').click();
  const panel = a.getByTestId('side-panel');
  await expect(panel.getByTestId('rt-record')).toContainText(l.reference);
  if (await panel.getByTestId('rt-action-start').isVisible()) await panel.getByTestId('rt-action-start').click();
  await panel.getByTestId('rt-action-complete').click();
  await a.getByTestId('reason-input').fill('Yes, it is fixed.');
  await a.getByTestId('reason-confirm').click();
  await expect(panel.getByTestId('rt-response')).toContainText('Yes, it is fixed.');
  await noRawKeys(a);
});

test('a follow-up task shows the letter it came from', async ({ browser }) => {
  const item = await reg.item('Inspection follow-up', 'restricted', [respId]);
  const l = await resp.letter('Inspection findings');
  const b = await as(browser, USERS.coResp.email);
  await open(b, l.reference);
  await action(b, 'create_follow_up');
  await expect(b.getByTestId('followup-title')).toHaveValue(`Follow up: ${l.reference}`);
  await expect(b.getByTestId('followup-create')).toBeDisabled();
  await pickItem(b, 'followup-item', item.reference);
  await b.getByTestId('followup-create').click();
  await b.getByTestId('follow-up-task').click();
  await expect(b).toHaveURL(/\/tasks\/TSK-/);
  await expect(b.getByTestId('task-source-letter')).toContainText(l.reference);
  await noRawKeys(b);
});

test('linking a letter to a restricted item takes its reply along and adds the people', async ({ browser }) => {
  // The responder is on neither item, so the registrar must agree to add them.
  const item = await reg.item('Board dispute', 'restricted');
  const l = await reg.letter('Dispute notice', { replyDueDate: day(4) });
  const reply = await reg.letter('Dispute answer', { type: 'outgoing', replyToId: l.id, responsibleId: respId });
  const a = await as(browser, USERS.coReg.email);
  await open(a, l.reference);
  await action(a, 'link');
  await pickItem(a, 'link-item', item.reference);
  await a.getByTestId('link-save').click();
  await expect(a.getByTestId('link-confirm-add')).toBeVisible();
  await a.getByTestId('link-save').click();
  await expect(a.getByTestId('letter-work-item')).toHaveText(item.reference);
  await open(a, reply.reference);
  await expect(a.getByTestId('letter-work-item')).toHaveText(item.reference);

  const out = await as(browser, USERS.coOut.email);
  for (const x of [l, reply]) {
    await out.goto(`/correspondence/${x.reference}`);
    await expect(out.getByTestId('letter-error')).toBeVisible();
  }
  const b = await as(browser, USERS.coResp.email);
  await open(b, reply.reference);
});

test('a letter on a finished work item is still answered; its follow-up needs another item', async ({ browser }) => {
  const item = await reg.item('Finished contract', 'restricted', [respId, apprId]);
  const other = await reg.item('Next contract', 'restricted', [respId]);
  const l = await reg.letter('Late invoice claim', { workItemId: item.id, responsibleId: respId, replyDueDate: day(4) });
  psql(`UPDATE lawms.work_items SET status = 'closed', closed_at_utc = now() WHERE id = '${item.id}'`);

  const b = await as(browser, USERS.coResp.email);
  await open(b, l.reference);
  await action(b, 'reply');
  await b.getByTestId('letter-file-input').setInputFiles({ name: 'answer.pdf', mimeType: 'application/pdf', buffer: PDF });
  await b.getByTestId('letter-save').click();
  const replyRef = b.getByTestId('letter-reference').filter({ hasNotText: l.reference });
  await expect(replyRef).toHaveText(/^COR-/);
  const reply = (await replyRef.textContent())!.trim();
  await open(b, reply);
  await action(b, 'submit');
  await b.getByTestId('letter-approver').click();
  await b.getByRole('option', { name: /Authorizer/ }).click();
  await b.getByTestId('submit-confirm').click();
  await expect(status(b)).toHaveText('In approval');
  const c = await as(browser, USERS.coAppr.email);
  await open(c, reply);
  await c.getByTestId('bar-approve').click();
  await c.getByTestId('decide-confirm').click();
  await expect(status(c)).toHaveText('Approved');

  await open(b, l.reference);
  await action(b, 'create_follow_up');
  await expect(b.getByTestId('followup-finished')).toContainText(item.reference);
  await pickItem(b, 'followup-item', other.reference);
  await b.getByTestId('followup-create').click();
  await expect(b.getByTestId('follow-up-task')).toBeVisible();
  expect(psql(`SELECT w.reference FROM lawms.tasks t JOIN lawms.work_items w ON w.id = t.work_item_id WHERE t.source_correspondence_id = '${l.id}'`)).toBe(other.reference);
  await noRawKeys(b);
});

// Reopening is for a manager who is on the letter.
test('reopening a letter needs a reason and a new reply date, or "no reply needed"', async ({ browser }) => {
  const l = await reg.letter('Insurance query', { responsibleId: userId(USERS.coMgr.email) });
  const b = await as(browser, USERS.coMgr.email);
  await open(b, l.reference);
  await action(b, 'close');
  await b.getByTestId('reason-confirm').click();
  await expect(status(b)).toHaveText('Closed');
  await action(b, 'reopen');
  await b.getByTestId('reopen-reason').fill('They asked again.');
  await b.getByTestId('reopen-no-reply').uncheck();
  await b.getByTestId('reopen-date').fill('');
  await expect(b.getByTestId('reopen-save')).toBeDisabled();
  await b.getByTestId('reopen-date').fill(day(4));
  await b.getByTestId('reopen-save').click();
  await expect(status(b)).toHaveText('In progress');
  await expect(b.getByTestId('letter-next')).toContainText('Reply due');
});

test('every permission together opens no letter; it shows only totals, and hands over by reference', async ({ browser }) => {
  const secret = await reg.letter('Sealed bid opening', { responsibleId: respId });
  const left = await reg.letter('Orphaned claim', { responsibleId: userId(USERS.coOut.email) });
  const m = await as(browser, USERS.coMgr.email);
  await m.goto('/correspondence?tab=all');
  await m.getByTestId('letter-search').fill(secret.reference);
  await expect(m.getByTestId('letter-empty')).toBeVisible();
  await m.goto(`/correspondence/${secret.reference}`);
  await expect(m.getByTestId('letter-error')).toBeVisible();
  await expect(m.locator('body')).not.toContainText('Sealed bid opening');

  await m.goto('/performance/team');
  await m.getByTestId('perf-tab-letters').click();
  const report = m.getByTestId('letter-report');
  await expect(report).toContainText('Test Responder');
  await expect(report).not.toContainText(/COR-\d{4}/);
  await expect(m.locator('body')).not.toContainText('Sealed bid opening');

  psql(`UPDATE lawms.users SET is_active = false WHERE email = '${USERS.coOut.email}'`);
  try {
    await m.goto('/handovers');
    const row = m.getByTestId('handover-row').filter({ hasText: left.reference });
    await expect(row).toContainText('Test Stranger left');
    await expect(m.locator('body')).not.toContainText('Orphaned claim');
    await row.getByTestId('handover-open').click();
    await pickPerson(m, 'handover-owner', 'Responder');
    await m.getByTestId('handover-reason').fill('Left the company.');
    await m.getByTestId('handover-save').click();
    await expect(row).toHaveCount(0);
  } finally {
    psql(`UPDATE lawms.users SET is_active = true WHERE email = '${USERS.coOut.email}'`);
  }
  await m.goto(`/correspondence/${left.reference}`);
  await expect(m.getByTestId('letter-error')).toBeVisible();
  const b = await as(browser, USERS.coResp.email);
  await open(b, left.reference);
  await noRawKeys(m);
});
