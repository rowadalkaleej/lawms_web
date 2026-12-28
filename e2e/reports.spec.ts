import { APIRequestContext, Browser, BrowserContext, Page, expect, request, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 09: report templates, writing, simple approval, revise, issue, follow-up and print against the real API (09 06-frontend §8). */

const API = process.env['E2E_API'] ?? 'http://localhost:5180';
const opened: Page[] = [];

const psql = (query: string) => execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
const userId = (email: string) => psql(`SELECT id FROM lawms.users WHERE email = '${email}'`);
const roleId = (name: string) => psql(`SELECT id FROM lawms.roles WHERE name = '${name}'`);
const lookup = (list: string, code: string) => psql(`SELECT id FROM lawms.lookup_items WHERE list_key = '${list}' AND code = '${code}'`);

type Ref = { id: string; reference: string };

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

  async dispose(): Promise<void> { await this.ctx.dispose(); }
}

/** Template names must be unique among active templates; Playwright re-runs beforeAll after a failure. */
const RUN = Date.now().toString(36).slice(-4);

const SECTIONS = [
  { key: 'summary', titleEn: 'Summary', titleAr: 'الملخص', kind: 'text', isRequired: true, guidance: 'Two or three lines.', defaultText: null },
  { key: 'analysis', titleEn: 'Analysis', titleAr: 'التحليل', kind: 'text', isRequired: false, guidance: null, defaultText: null },
  { key: 'recs', titleEn: 'Recommendations', titleAr: 'التوصيات', kind: 'recommendations', isRequired: false, guidance: null, defaultText: null },
];

async function template(nameEn: string, nameAr: string, steps: { nameEn: string; nameAr: string; roleId: string | null; userId: string | null }[]): Promise<string> {
  const t = await mgr.call<{ id: string }>('POST', '/api/report-templates', {
    nameEn: `${nameEn} ${RUN}`, nameAr: `${nameAr} ${RUN}`, description: null, reportTypeId: lookup('report_types', 'e2e_memo'), requiredAttachments: ['Signed contract copy'],
    sections: SECTIONS, steps, version: null,
  });
  return t.id;
}

async function asUser(browser: Browser, email: string, lang: 'en' | 'ar' = 'en'): Promise<Page> {
  const ctx: BrowserContext = await browser.newContext({ locale: lang === 'en' ? 'en-GB' : 'ar-SA' });
  await ctx.addInitScript((l) => localStorage.setItem('lawms.lang', l), lang);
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
  await expect(page.locator('body')).not.toContainText(/\breports\.[a-z]+[A-Za-z.]*\b|errors\.Report/);
}

async function action(page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('report-actions')).toBeVisible();
  await expect(page.getByTestId('report-actions').locator('button').first()).toBeVisible();
  const direct = page.getByTestId('report-actions').getByTestId(`action-${name}`);
  if (!(await direct.isVisible())) await page.getByTestId('action-more').click();
  await page.getByTestId(`action-${name}`).click();
}

/** API clients signed in once: the API allows 5 sign-ins per account per minute. */
test.use({ actionTimeout: 15_000 });

let mgr: Client;
let writer: Client;
let twoSteps: string;
let noSteps: string;

test.beforeAll(async () => {
  mgr = await Client.signIn(USERS.rpMgr.email);
  writer = await Client.signIn(USERS.rpAuthor.email);
  twoSteps = await template('E2E two step memo', 'مذكرة اختبار بخطوتين', [
    { nameEn: 'Team review', nameAr: 'مراجعة الفريق', roleId: roleId('e2e_rp_lead'), userId: null },
    { nameEn: 'Final sign-off', nameAr: 'الاعتماد النهائي', roleId: null, userId: userId(USERS.rpChief.email) },
  ]);
  noSteps = await template('E2E direct memo', 'مذكرة اختبار مباشرة', []);
});

test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.context().close();
});

test.afterAll(async () => {
  await mgr?.dispose();
  await writer?.dispose();
});

test('author writes a report, the first approver returns it, then both steps approve and it is issued', async ({ browser }) => {
  test.setTimeout(180_000);
  // Create from the list (side panel, row 5 A).
  const author = await asUser(browser, USERS.rpAuthor.email);
  await author.goto('/reports');
  await author.getByTestId('new-report').click();
  const panel = author.getByTestId('side-panel');
  await panel.getByTestId('report-template').filter({ hasText: 'E2E two step memo' }).click();
  await panel.getByTestId('report-title').fill('Supply contract memo');
  await panel.getByTestId('report-addressed').fill('Legal affairs');
  await panel.getByTestId('report-create-save').click();
  await expect(author).toHaveURL(/\/reports\/RPT-\d{4}-\d{4,}$/);
  const reference = (await author.getByTestId('report-reference').textContent())!.trim();

  // Sections save by themselves (row 4 A).
  await expect(author.getByTestId('section-summary')).toBeVisible();
  await author.getByTestId('section-summary').locator('textarea').fill('The supplier asks to extend the contract for one year.');
  await expect(author.getByTestId('save-summary')).toHaveClass(/saved/, { timeout: 10_000 });
  await author.getByTestId('rec-add').click();
  await author.getByTestId('rec-input').first().fill('Extend the contract with a 5% price cap.');
  await author.getByTestId('rec-add').click();
  await author.getByTestId('rec-input').nth(1).fill('Ask for a new bank guarantee.');
  await author.getByTestId('rec-save').click();
  await expect(author.getByTestId('rec-save')).toBeHidden();
  await expect(author.getByTestId('attachments-reminder')).toContainText('Signed contract copy');

  // Submit: pick one person for the role step; the named step shows its person (row 6 A).
  await action(author, 'submit');
  await expect(author.getByTestId('submit-step')).toHaveCount(2);
  await expect(author.getByTestId('submit-attachments')).toBeVisible();
  await expect(author.getByTestId('submit-confirm')).toBeDisabled();
  await author.getByTestId('submit-approver-1').click();
  await author.getByRole('option', { name: /Approver/ }).click();
  await author.getByTestId('submit-confirm').click();
  await expect(author.locator('lawms-report-status')).toContainText('In approval');
  await noRawKeys(author);

  // First approver returns it with a note from the decide tab.
  const lead = await asUser(browser, USERS.rpLead.email);
  await lead.goto('/reports?tab=decide');
  await expect(lead.getByTestId('count-decide')).toHaveText('1');
  await lead.getByTestId('report-row').filter({ hasText: 'Supply contract memo' }).getByRole('link').first().click();
  await lead.getByTestId('side-panel').getByTestId('open-full').click();
  await expect(lead.getByTestId('decide-bar')).toBeVisible();
  await lead.getByTestId('bar-return').click();
  await expect(lead.getByTestId('decide-confirm')).toBeDisabled();
  await lead.getByTestId('decide-note').fill('Add the price history.');
  await lead.getByTestId('decide-confirm').click();
  await expect(lead.getByTestId('decide-bar')).toBeHidden();

  // Author sees the note, edits and submits again: the last approver is preselected.
  await author.reload();
  await expect(author.getByTestId('return-note')).toContainText('Add the price history.');
  await author.getByTestId('section-analysis').locator('textarea').fill('Prices rose 3% a year since 2023.');
  await expect(author.getByTestId('save-analysis')).toHaveClass(/saved/, { timeout: 10_000 });
  await action(author, 'submit');
  await expect(author.getByTestId('submit-confirm')).toBeEnabled();
  await author.getByTestId('submit-confirm').click();
  await expect(author.locator('lawms-report-status')).toContainText('In approval');

  await lead.reload();
  await lead.getByTestId('bar-approve').click();
  await lead.getByTestId('decide-confirm').click();
  await expect(lead.getByTestId('decide-bar')).toBeHidden();

  const chief = await asUser(browser, USERS.rpChief.email);
  await chief.goto(`/reports/${reference}`);
  await chief.getByTestId('bar-approve').click();
  await chief.getByTestId('decide-confirm').click();
  await expect(chief.locator('lawms-report-status')).toContainText('Approved');

  // History card under the document (Read A + owner's comment).
  await expect(chief.getByTestId('report-history').locator('li')).toHaveCount(5);
  await expect(chief.getByTestId('report-history')).toContainText('Add the price history.');

  // Issue (reports.issue holder).
  const boss = await asUser(browser, USERS.rpMgr.email);
  await boss.goto(`/reports/${reference}`);
  await action(boss, 'issue');
  await boss.getByTestId('issue-confirm').click();
  await expect(boss.locator('lawms-report-status')).toContainText('Issued');
  await expect(boss.getByTestId('report-document')).toContainText('Extend the contract with a 5% price cap.');
  await noRawKeys(boss);

  // Follow-up task from a recommendation.
  await boss.getByTestId('rec-row').first().getByTestId('rec-followup').click();
  await expect(boss.getByTestId('followup-title')).toHaveValue(/Extend the contract/);
  await boss.getByTestId('followup-create').click();
  await expect(boss.getByTestId('rec-task').first()).toContainText(/TSK-/);
  await expect(boss.getByTestId('followup-progress')).toContainText('0');
  expect(psql(`SELECT count(*) FROM lawms.tasks t JOIN lawms.reports r ON r.id = t.source_report_id WHERE r.reference = '${reference}'`)).toBe('1');
});

test('a template without steps is finalised directly, then revised and the revision discarded', async ({ browser }) => {
  test.setTimeout(90_000);
  const r = await writer.call<Ref>('POST', '/api/reports', {
    templateId: noSteps, title: 'Direct memo', addressedTo: null, workItemId: null, taskId: null, level: null, dueDate: null,
    contributorIds: [], confirmAddToWorkItem: false,
  });
  const detail = await writer.call<{ sections: { key: string; version: number }[] }>('GET', `/api/reports/${r.reference}`);
  const s = detail.sections.find((x) => x.key === 'summary')!;
  await writer.call('PUT', `/api/reports/${r.id}/sections/summary`, { body: 'Short summary.', version: s.version });

  const page = await asUser(browser, USERS.rpAuthor.email);
  await page.goto(`/reports/${r.reference}`);
  await action(page, 'finalise');
  await page.locator('mat-dialog-container button.mat-mdc-unelevated-button').click();
  await expect(page.locator('lawms-report-status')).toContainText('Approved');

  await action(page, 'revise');
  await page.getByTestId('reason-input').fill('Numbers changed.');
  await page.getByTestId('reason-confirm').click();
  await expect(page.getByTestId('revision-banner')).toBeVisible();
  await expect(page.locator('lawms-report-version')).toContainText('2');

  await action(page, 'discard_revision');
  await page.locator('mat-dialog-container button.mat-mdc-unelevated-button').click();
  await expect(page.getByTestId('revision-banner')).toBeHidden();
  await expect(page.locator('lawms-report-status')).toContainText('Approved');
  await noRawKeys(page);
});

test('print page shows a draft watermark and the cover page', async ({ browser }) => {
  const r = await mgr.call<Ref>('POST', '/api/reports', {
    templateId: noSteps, title: 'Print memo', addressedTo: 'Board', workItemId: null, taskId: null, level: null, dueDate: null, contributorIds: [],
    confirmAddToWorkItem: false,
  });
  const page = await asUser(browser, USERS.rpChief.email);
  await page.goto(`/reports/${r.reference}/print`);
  await expect(page.getByTestId('print-cover')).toBeVisible();
  await expect(page.getByTestId('print-title')).toContainText('Print memo');
  await expect(page.getByTestId('print-watermark')).toBeVisible();
  await noRawKeys(page);
});

test('a restricted report stays hidden from someone not on it; an internal one is open to report readers', async ({ browser }) => {
  const body = { templateId: noSteps, addressedTo: null, workItemId: null, taskId: null, dueDate: null, contributorIds: [], confirmAddToWorkItem: false };
  const secret = await mgr.call<Ref>('POST', '/api/reports', { ...body, title: 'Private memo', level: 'restricted', onlyMe: true });
  await mgr.call<Ref>('POST', '/api/reports', { ...body, title: 'Open memo', level: null });
  const page = await asUser(browser, USERS.rpOut.email);
  await page.goto(`/reports/${secret.reference}`);
  await expect(page.getByTestId('report-error')).toBeVisible();
  await page.goto('/reports?tab=all');
  await expect(page.getByTestId('report-row').filter({ hasText: 'Open memo' }).first()).toBeVisible();
  await expect(page.getByTestId('report-row').filter({ hasText: 'Private memo' })).toHaveCount(0);
});

test('admin creates a template with one role step in the editor', async ({ browser }) => {
  const page = await asUser(browser, USERS.rpMgr.email);
  await page.goto('/admin/templates');
  await page.getByTestId('new-template').click();
  const ed = page.getByTestId('template-editor');
  await ed.getByTestId('template-name-en').fill('E2E UI memo');
  await ed.getByTestId('template-name-ar').fill('مذكرة من الواجهة');
  await ed.getByTestId('template-type').click();
  await page.getByRole('option', { name: 'Legal memo' }).click();
  await ed.getByTestId('template-add-step').click();
  await ed.getByTestId('template-step').first().locator('input').first().fill('مراجعة القائد');
  await ed.getByTestId('template-step').first().locator('input').nth(1).fill('Lead review');
  await ed.getByTestId('template-step-role').click();
  await page.getByRole('option', { name: 'E2E report approver' }).click();
  await ed.getByTestId('template-add-section').click();
  await expect(ed.getByTestId('template-section')).toHaveCount(2);
  await ed.getByTestId('section-title-ar').nth(1).fill('الوقائع');
  await ed.getByTestId('section-title-en').nth(1).fill('Facts');
  await page.getByTestId('template-save').click();
  await expect(page.getByText('E2E UI memo')).toBeVisible();
  expect(psql(`SELECT count(*) FROM lawms.report_template_steps s JOIN lawms.report_templates t ON t.id = s.template_id WHERE t.name_en = 'E2E UI memo'`)).toBe('1');
  await noRawKeys(page);
});
