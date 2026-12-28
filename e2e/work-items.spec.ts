import { Browser, BrowserContext, Locator, Page, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { PASSWORD, USERS } from './seed';

/** Feature 05: work items end to end against the real API (05 06-frontend §12). */

type Viewport = { width: number; height: number };

async function context(browser: Browser, viewport?: Viewport): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'en-GB', ...(viewport ? { viewport } : {}) });
  await ctx.addInitScript(() => localStorage.setItem('lawms.lang', 'en'));
  return ctx;
}

const opened: Page[] = [];

async function asUser(browser: Browser, email: string, viewport?: Viewport): Promise<Page> {
  const page = await (await context(browser, viewport)).newPage();
  opened.push(page);
  await page.goto('/auth/login');
  await page.locator('input[formcontrolname="email"]').fill(email);
  await page.locator('input[formcontrolname="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/overview/);
  // Sign-in switches to the account's language (Arabic); a new page load goes back to English. Wait for the restore refresh.
  await page.goto('/overview');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  return page;
}

function sql(query: string): string {
  return execFileSync('psql', [process.env['LAWMS_E2E_DB']!, '-At', '-c', query], { encoding: 'utf8' }).trim();
}

async function pickPerson(scope: Page | Locator, testId: string, search: string): Promise<void> {
  const input = scope.getByTestId(testId);
  await input.click();
  await input.fill(search);
  const page = 'page' in scope ? scope.page() : scope;
  await page.getByTestId('person-option').filter({ hasText: search }).first().click();
}

interface NewItem { title: string; level?: 'internal' | 'restricted'; members?: string[]; category?: string; }

/** Creates an item from the list's side panel and returns its reference. */
async function createItem(page: Page, item: NewItem): Promise<string> {
  await page.goto('/work-items');
  await page.getByTestId('new-work-item').click();
  const panel = page.getByTestId('side-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('wi-title').fill(item.title);
  await panel.getByTestId('wi-description').fill('Created by the end-to-end tests.');
  await panel.getByTestId('wi-category').click();
  await page.getByRole('option', { name: item.category ?? 'Contract review' }).click();
  if (item.level && item.level !== 'internal') await panel.getByTestId(`level-${item.level}`).click();
  for (const m of item.members ?? []) await pickPerson(panel, 'wi-members', m);
  if (item.level === 'restricted' && !item.members?.length) {
    // Restricted with nobody named: saving waits for "only me".
    await expect(panel.getByTestId('create-save')).toBeDisabled();
    await panel.getByTestId('wi-only-me').click();
  }
  await panel.getByTestId('create-save').click();
  // After saving, the panel shows the new item.
  const ref = panel.getByTestId('wi-reference');
  await expect(ref).toHaveText(/^WI-\d{4}-\d{4}$/);
  await expect(panel.getByTestId('wi-heading')).toHaveText(item.title);
  return (await ref.textContent())!.trim();
}

async function openItem(page: Page, reference: string): Promise<void> {
  await page.goto(`/work-items/${reference}`);
  await expect(page.getByTestId('wi-reference')).toHaveText(reference);
}

async function action(page: Page, name: string): Promise<void> {
  const direct = page.getByTestId(`action-${name}`).first();
  if (await direct.isVisible()) { await direct.click(); return; }
  await page.getByTestId('action-more').first().click();
  await page.getByRole('menuitem').and(page.getByTestId(`action-${name}`)).click();
}

async function noRawKeys(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/workItems\.|deleted\.[a-z]|errors\.(WorkItem|Attachment)/);
}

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

test.describe('work items', () => {
  test.describe.configure({ timeout: 120_000 });
  test.afterEach(async ({}, info) => {
    if (process.env['E2E_FAIL_SHOTS'] && info.status !== info.expectedStatus) {
      for (const [i, p] of opened.entries()) await p.screenshot({ path: `${process.env['E2E_FAIL_SHOTS']}/${info.title.slice(0, 20)}-${i}.png` }).catch(() => undefined);
    }
    for (const p of opened.splice(0)) await p.context().close().catch(() => undefined);
  });
  test('create in the side panel; restricted items stay hidden from everyone not on them', async ({ browser }) => {
    const owner = await asUser(browser, USERS.wiOwner.email);
    const ref = await createItem(owner, { title: 'Restricted settlement talks', level: 'restricted', members: ['Test Member'] });
    await noRawKeys(owner);

    // The list shows it in Active and Mine, with the counts.
    await owner.goto('/work-items');
    await expect(owner.getByTestId('wi-row').filter({ hasText: ref })).toBeVisible();
    await owner.getByTestId('tab-mine').click();
    await expect(owner).toHaveURL(/tab=mine/);
    await expect(owner.getByTestId('wi-row').filter({ hasText: ref })).toBeVisible();
    await expect(owner.getByTestId('count-mine')).toHaveText('1');

    // The member sees it.
    const member = await asUser(browser, USERS.wiMember.email);
    await openItem(member, ref);
    await expect(member.getByTestId('wi-owner').or(member.getByTestId('wi-level'))).toBeVisible();

    // Someone not on it: not in the list, and the direct link answers "not found" (no hint that it exists).
    const outsider = await asUser(browser, USERS.wiOutsider.email);
    await outsider.goto('/work-items?tab=all');
    await expect(outsider.getByTestId('wi-empty')).toBeVisible();
    await outsider.goto(`/work-items/${ref}`);
    await expect(outsider.getByTestId('wi-missing')).toBeVisible();

    // No role opens a restricted item for someone who isn't on it.
    const lead = await asUser(browser, USERS.wiLead.email);
    await lead.goto(`/work-items/${ref}`);
    await expect(lead.getByTestId('wi-missing')).toBeVisible();

    // The same with nobody else on it: "only me".
    const conf = await createItem(owner, { title: 'Private board opinion', level: 'restricted', category: 'Legal opinion' });
    await lead.goto(`/work-items/${conf}`);
    await expect(lead.getByTestId('wi-missing')).toBeVisible();
    await outsider.goto(`/work-items/${conf}`);
    await expect(outsider.getByTestId('wi-missing')).toBeVisible();
    // Search and filters live in the URL.
    await owner.goto('/work-items?tab=all');
    await owner.getByTestId('wi-search').fill('board opinion');
    await expect(owner).toHaveURL(/q=board/);
    await expect(owner.getByTestId('wi-row')).toHaveCount(1);
  });

  test('lifecycle: start, post an update, ask to close, approver sends back, then approves', async ({ browser }) => {
    const owner = await asUser(browser, USERS.wiOwner.email);
    const ref = await createItem(owner, { title: 'Supply contract renewal' });
    await openItem(owner, ref);

    await action(owner, 'start');
    await expect(owner.getByTestId('wi-status').first()).toContainText('In progress');

    // Post an update from the Updates tab.
    await action(owner, 'post_update');
    await expect(owner).toHaveURL(/tab=updates/);
    await owner.getByTestId('update-body').fill('Draft sent to the supplier.');
    await owner.getByTestId('update-post').click();
    await expect(owner.getByTestId('update-row').first()).toContainText('Draft sent to the supplier.');

    // Close: approval is needed, so the dialog asks for an approver.
    await action(owner, 'close');
    await owner.getByTestId('close-outcome').fill('Renewed for one year.');
    await pickPerson(owner, 'close-approver', 'Test Lead');
    await owner.getByTestId('close-confirm').click();
    await expect(owner.getByTestId('closure-waiting')).toContainText('Test Lead');
    await expect(owner.getByTestId('wi-status').first()).toContainText('In review');

    // The approver sends it back with a note.
    const lead = await asUser(browser, USERS.wiLead.email);
    await openItem(lead, ref);
    await expect(lead.getByTestId('closure-card')).toContainText('Renewed for one year.');
    await lead.getByTestId('closure-reject').click();
    await lead.getByTestId('reason-input').fill('Attach the signed copy first.');
    await lead.getByTestId('reason-confirm').click();
    await expect(lead.getByTestId('closure-card')).toHaveCount(0);

    // The owner sees it back in progress, and why in the history.
    await owner.goto(`/work-items/${ref}?tab=history`);
    await expect(owner.getByTestId('wi-status').first()).toContainText('In progress');
    await expect(owner.getByTestId('activity-row').filter({ hasText: 'sent it back to work' })).toContainText('Attach the signed copy first.');

    // Second try: approved.
    await action(owner, 'close');
    await owner.getByTestId('close-outcome').fill('Renewed, signed copy attached.');
    await pickPerson(owner, 'close-approver', 'Test Lead');
    await owner.getByTestId('close-confirm').click();
    await lead.reload();
    await lead.getByTestId('closure-approve').click();
    await lead.getByTestId('reason-confirm').click();
    await expect(lead.getByTestId('wi-status').first()).toContainText('Closed');
    // The history tells the story.
    await lead.goto(`/work-items/${ref}?tab=history`);
    await expect(lead.getByTestId('activity-row').filter({ hasText: 'approved closing' })).toBeVisible();
    await noRawKeys(lead);
  });

  test('ask for an update, mention someone in a comment, transfer ownership', async ({ browser }) => {
    const owner = await asUser(browser, USERS.wiOwner.email);
    const ref = await createItem(owner, { title: 'Lease dispute', members: ['Test Member'], category: 'Court case' });

    // Asking for updates needs work_items.manage (the chief here).
    const chief = await asUser(browser, USERS.wiManager.email);
    await openItem(chief, ref);
    await action(chief, 'request_update');
    await chief.getByTestId('reason-input').fill('Where are we with the hearing date?');
    await chief.getByTestId('reason-confirm').click();

    await openItem(owner, ref);
    await expect(owner.getByTestId('update-request')).toContainText('Test Chief asked for an update');

    // Comments with a mention of a person on the item.
    await owner.goto(`/work-items/${ref}?tab=comments`);
    const box = owner.getByTestId('comment-body');
    await box.click();
    await box.pressSequentially('Please check this @Mem');
    await owner.getByTestId('mention-list').getByText('Test Member').click();
    await owner.getByTestId('comment-send').click();
    await expect(owner.getByTestId('comment-row').first()).toContainText('@Test Member');
    await expect.poll(() => sql(`SELECT count(*) FROM lawms.notifications n JOIN lawms.users u ON u.id = n.recipient_user_id
      WHERE u.email = '${USERS.wiMember.email}' AND n.type = 'work_item.mentioned'`), { timeout: 15_000 }).toBe('1');

    // Transfer to the member (work_items.transfer: the chief).
    await chief.reload();
    await action(chief, 'transfer');
    await pickPerson(chief, 'transfer-owner', 'Test Member');
    await chief.getByTestId('transfer-reason').fill('The owner is on leave next week.');
    await chief.getByTestId('transfer-confirm').click();
    await expect(chief.getByTestId('transfer-confirm')).toHaveCount(0);
    await chief.goto(`/work-items/${ref}?tab=people`);
    await expect(chief.getByTestId('person-row').filter({ hasText: 'Test Member' }).first()).toContainText('Owner');
  });

  test('files: upload, refuse bad files, preview and download', async ({ browser }) => {
    const owner = await asUser(browser, USERS.wiOwner.email);
    const ref = await createItem(owner, { title: 'Opinion on the new policy', category: 'Legal opinion' });
    await owner.goto(`/work-items/${ref}?tab=files`);

    await owner.getByTestId('file-input').setInputFiles([
      { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Meeting notes\n\n**Decision:** go ahead.\n\n<script>alert(1)</script>\n') },
      { name: 'scan.pdf', mimeType: 'application/pdf', buffer: tinyPdf() },
      { name: 'tool.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
      { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('this is not a pdf at all') },
    ]);
    // Refused in the browser by its name, and by the server by its content.
    await expect(owner.getByTestId('upload-refused')).toHaveCount(2, { timeout: 15_000 });
    await expect(owner.getByTestId('upload-row').filter({ hasText: 'tool.exe' }).getByTestId('upload-refused')).toContainText('not allowed');
    await expect(owner.getByTestId('upload-row').filter({ hasText: 'fake.pdf' }).getByTestId('upload-refused')).toContainText('does not match');
    await expect(owner.getByTestId('file-row')).toHaveCount(2);

    // Markdown preview is rendered and the script is shown as text, never run.
    await owner.getByTestId('file-row').filter({ hasText: 'notes.md' }).getByTestId('file-preview').click();
    const md = owner.getByTestId('preview-md');
    await expect(md.locator('h1')).toHaveText('Meeting notes');
    await expect(md.locator('script')).toHaveCount(0);
    await owner.keyboard.press('Escape');

    await owner.getByTestId('file-row').filter({ hasText: 'scan.pdf' }).getByTestId('file-preview').click();
    await expect(owner.getByTestId('preview-pdf')).toBeVisible();
    // Chrome refuses its PDF viewer inside a sandboxed frame (blank page), so the frame must not be sandboxed.
    await expect(owner.getByTestId('preview-pdf')).not.toHaveAttribute('sandbox');
    await owner.keyboard.press('Escape');

    const download = owner.waitForEvent('download');
    await owner.getByTestId('file-row').filter({ hasText: 'scan.pdf' }).getByTestId('file-download').click();
    expect((await download).suggestedFilename()).toBe('scan.pdf');
    await noRawKeys(owner);
  });

  test('archive, then delete for good with the reference and password; the deleted record remains', async ({ browser }) => {
    const chief = await asUser(browser, USERS.wiManager.email);
    // Settings: allow deleting right after archiving (default is 30 days).
    await chief.goto('/admin/configuration');
    await chief.getByRole('tab', { name: 'Work items' }).click();
    const form = chief.getByTestId('wi-settings');
    await expect(form.getByTestId('wi-set-delete-days')).toHaveValue('30');
    await form.getByTestId('wi-set-delete-days').fill('0');
    await chief.getByTestId('wi-set-save').click();
    await expect(chief.getByText('Work item settings saved.')).toBeVisible();
    await expect.poll(() => sql('SELECT delete_after_archive_days FROM lawms.work_item_settings')).toBe('0');

    const ref = await createItem(chief, { title: 'Old notice to archive' });
    await openItem(chief, ref);
    // The chief may close without approval.
    await action(chief, 'close');
    await chief.getByTestId('close-outcome').fill('No longer needed.');
    await chief.getByTestId('close-confirm').click();
    await expect(chief.getByTestId('wi-status').first()).toContainText('Closed');

    await action(chief, 'archive');
    await chief.getByTestId('reason-input').fill('Year-end clean up.');
    await chief.getByTestId('reason-confirm').click();
    await expect(chief.getByTestId('wi-archived')).toBeVisible();

    await chief.getByTestId('banner-delete').click();
    const confirm = chief.getByTestId('delete-confirm');
    await chief.getByTestId('delete-reason').fill('Duplicate of another item.');
    await chief.getByTestId('delete-reference').fill('WI-0000-0000');
    await chief.getByTestId('delete-password').fill(PASSWORD);
    await expect(confirm).toBeDisabled();
    await chief.getByTestId('delete-reference').fill(ref);
    // A wrong password keeps the dialog open with a message (and does not sign out).
    await chief.getByTestId('delete-password').fill('wrong-password');
    await confirm.click();
    await expect(chief.getByText('The password is not correct.')).toBeVisible();
    await chief.getByTestId('delete-password').fill(PASSWORD);
    await confirm.click();
    await expect(chief).toHaveURL(/\/work-items(\?|$)/);

    await chief.goto(`/work-items/${ref}`);
    await expect(chief.getByTestId('wi-missing')).toBeVisible();
    await chief.goto('/admin/deleted-records');
    await expect(chief.getByTestId('deleted-row').filter({ hasText: ref })).toBeVisible();
    await chief.getByTestId('deleted-row').filter({ hasText: ref }).getByRole('button', { name: ref }).click();
    await expect(chief.getByTestId('deleted-record')).toContainText('Duplicate of another item.');
    await noRawKeys(chief);
  });

  test('phone: cards, new item page, details in a bottom sheet', async ({ browser }) => {
    const phone = await asUser(browser, USERS.wiPhone.email, { width: 390, height: 844 });
    await phone.goto('/work-items');
    await phone.getByTestId('new-work-item').click();
    await expect(phone).toHaveURL(/\/work-items\/new/);
    await phone.getByTestId('wi-title').fill('Phone created item');
    await phone.getByTestId('wi-category').click();
    await phone.getByRole('option', { name: 'Contract review' }).click();
    await phone.getByTestId('create-save').click();
    await expect(phone).toHaveURL(/\/work-items\/WI-\d{4}-\d{4}/);
    await phone.goto('/work-items');
    await phone.getByText('Phone created item').click();
    await expect(phone.getByTestId('side-panel')).toBeVisible();
    await expect(phone.getByTestId('side-panel').getByTestId('wi-heading')).toHaveText('Phone created item');
    await noRawKeys(phone);
  });
});
