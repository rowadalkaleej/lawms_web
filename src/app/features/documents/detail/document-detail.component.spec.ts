import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError } from '../../../core/http/api-error';
import { LanguageService } from '../../../core/i18n/language.service';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { documentDetail, documentMeta, documentVersion, emptyPage, noPhotos, person } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { InboxApi } from '../../inbox/data/inbox.api';
import { RoutingHistoryRow } from '../../inbox/data/inbox.models';
import { DocumentDetail } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentDetailComponent } from './document-detail.component';

const sent = {
  id: 'r1', reference: 'RT-2026-0001', purpose: 'information', from: person('u1'), to: person('u2'), status: 'received', createdAt: '2026-12-21T09:00:00Z',
  acknowledgedAt: null, finishedAt: null, dueDate: null, overdue: false, subjectKind: 'document', subjectReference: 'DOC-2026-0001', instructions: null,
  response: null, reason: null, textHidden: false, parentReference: null,
} as RoutingHistoryRow;

describe('DocumentDetailComponent', () => {
  let answer: () => Observable<DocumentDetail>;
  const meta = vi.fn(() => of(documentMeta));
  const content = vi.fn(() => of(new Blob(['x'])));
  const approve = vi.fn();
  const options = vi.fn(() => of({ purposes: ['information'], activeDelegation: null, canRoute: true }));
  const history = vi.fn((...args: unknown[]) => of({ items: args.length ? [sent] : [], totalCount: 1 }));
  let fixture: ComponentFixture<DocumentDetailComponent>;

  const show = async (d: Partial<DocumentDetail> | ApiError, inPanel = false) => {
    answer = () => (d instanceof ApiError ? throwError(() => d) : of(documentDetail(d)));
    fixture = TestBed.createComponent(DocumentDetailComponent);
    fixture.componentRef.setInput('reference', 'DOC-2026-0001');
    fixture.componentRef.setInput('inPanel', inPanel);
    await settle();
  };
  const settle = async () => { await fixture.whenStable(); fixture.detectChanges(); await fixture.whenStable(); };
  const all = (id: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const text = (id: string) => all(id)[0]?.textContent?.trim() ?? null;

  beforeEach(() => {
    for (const f of [meta, content, options, history]) f.mockClear();
    approve.mockReset().mockImplementation(() => of({ version: 8 }));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/1');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), noPhotos, { provide: NotificationsStore, useValue: { readFor: () => undefined } },
        { provide: DocumentsApi, useValue: { get: () => answer(), meta, content, approve, activity: emptyPage } },
        { provide: InboxApi, useValue: { options, history } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read']));
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('offers only what the server allows, with "Send" beside the main button', async () => {
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'inbox.read']));
    await show({ allowedActions: ['send'] });
    expect(all('action-add_version').length + all('action-more').length).toBe(0);
    expect(text('route-record')).toBe('Send');
    expect(options).toHaveBeenCalledWith('document', 'd1', false);
    await show({ allowedActions: ['add_version', 'edit'] });
    expect(text('action-add_version')).toContain('New version');
    expect(all('action-more').length).toBe(1);
    expect(all('route-record').length).toBe(0);
  });

  it.each([false, true])('shows who it was sent to, only to someone who has an inbox (in the panel: %s)', async (inPanel) => {
    await show({}, inPanel);
    expect(all('document-sent-to').length).toBe(0);
    expect(history).not.toHaveBeenCalled();
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'inbox.read']));
    await show({}, inPanel);
    expect(history.mock.calls[0].slice(0, 2)).toEqual(['document', 'd1']);
    expect(text('document-sent-to')).toMatch(/Sent to.*RT-2026-0001/s);
  });

  it('names the state of the versions in the header', async () => {
    await show({ currentNumber: 3, approvedNumber: 2, lastNumber: 3, versions: [documentVersion(3), documentVersion(2), documentVersion(1)] });
    expect(text('document-version')).toBe('Version 3');
    expect(text('document-approval')).toBe('Approved: version 2');
    expect(all('version-row').map((r) => r.dataset['number'])).toEqual(['3', '2', '1']);
    expect(all('version-current').length).toBe(1);

    await show({ approvedNumber: 1, versions: [documentVersion(1, { approved: { by: person('u3'), atUtc: '2026-12-21T09:00:00Z', byDefault: true } })] });
    expect(text('document-approval')).toBe('Approved by default');
  });

  it('says when there is no current file, and hides the file of a withdrawn version', async () => {
    const withdrawn = { by: person('u3', 'Test Lead'), atUtc: '2026-12-21T09:00:00Z', reason: 'Wrong file' };
    await show({ currentNumber: null, versions: [documentVersion(1, { name: null, kind: null, sizeBytes: null, canPreview: false, canDownload: false, withdrawn })] });
    expect(text('document-version')).toBe('No current file');
    expect(all('document-no-current').length).toBe(1);
    expect(text('version-withdrawn-by')).toMatch(/Test Lead.*Wrong file/s);
    expect(all('version-download').length + all('version-preview').length).toBe(0);
    expect(content).not.toHaveBeenCalled();
  });

  it('previews the current version on its page, not in the side panel', async () => {
    await show({}, true);
    expect(content).not.toHaveBeenCalled();
    await show({});
    expect(content).toHaveBeenCalledWith('d1', 1, true);
    expect(all('document-preview').length).toBe(1);
  });

  it('does not preview a file that is neither a PDF nor a picture', async () => {
    await show({ versions: [documentVersion(1, { kind: 'word', name: 'lease.docx', canPreview: false })] });
    expect(content).not.toHaveBeenCalled();
    expect(all('version-download').length).toBe(1);
  });

  it('shows the legal hold in words, with who, when and why', async () => {
    await show({ legalHold: { by: person('u3', 'Test Manager'), atUtc: '2026-12-21T09:00:00Z', reason: 'Evidence' } });
    expect(text('document-hold')).toBe('Legal hold');
    expect(text('document-hold-line')).toMatch(/Test Manager.*Evidence/s);
  });

  it('does not name a record the person can not open', async () => {
    await show({ link: { hidden: true }, confidentiality: 'restricted', ownConfidentiality: 'restricted', audience: 'named', people: [person('u1'), person('u2'), person('u3')] });
    expect(text('document-link-hidden')).toBe("Linked to a record you can't open");
    expect(all('document-link').length).toBe(0);
    expect(text('document-who')).toMatch(/Restricted · 3 people/);
  });

  it('works for someone who is assigned without the permission of the module', async () => {
    TestBed.inject(AuthStore).setUser(makeUser([]));
    await show({});
    expect(meta).not.toHaveBeenCalled();
    expect(text('document-heading')).toBe('Lease agreement');
    expect((fixture.nativeElement as HTMLElement).querySelector('a.back')).toBeNull();
  });

  it.each([[404, 'Document.NotFound'], [403, 'Permission.Missing']])('shows the reason and no retry on %s', async (status, code) => {
    await show(new ApiError(status, code));
    expect(all('document-error').length).toBe(1);
    expect(all('document-error')[0].querySelector('button')).toBeNull();
  });

  it('approves a version when the server says so, with the row version', async () => {
    await show({ versions: [documentVersion(1, { canApprove: true })] });
    expect(all('version-withdraw').length + all('version-unapprove').length).toBe(0);
    all('version-approve')[0].click();
    await settle();
    expect(approve).toHaveBeenCalledWith('d1', 1, 7);
  });

  it('asks to reload when someone else changed the document', async () => {
    approve.mockImplementation(() => throwError(() => new ApiError(409, 'Document.Concurrency')));
    await show({ versions: [documentVersion(1, { canApprove: true })] });
    all('version-approve')[0].click();
    await settle();
    expect(all('document-stale').length).toBe(1);
  });

  // ── found in the review of the diff ──

  const reload = async () => { await (fixture.componentInstance as unknown as { load(): Promise<void> }).load(); await settle(); };

  it.each([403, 404])('stops showing the document when a reload says it is not open to me any more (%s)', async (status) => {
    await show({});
    expect(all('document-heading').length).toBe(1);
    answer = () => throwError(() => new ApiError(status, 'Document.NotFound'));
    await reload();
    expect(all('document-heading').length).toBe(0);
    expect(all('document-error').length).toBe(1);
  });

  it('keeps the document and says so when a reload fails for another reason', async () => {
    await show({});
    answer = () => throwError(() => new ApiError(500, 'General.Unknown'));
    await reload();
    expect(all('document-heading').length).toBe(1);
    expect(all('document-error').length).toBe(1);
  });

  it('says the page is out of date after a dialog met a conflict, also when the dialog is cancelled', async () => {
    const closed = new Subject<boolean | undefined>();
    const form = { conflict: signal(true) };
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => closed, componentInstance: form } as never);
    await show({ allowedActions: ['edit'] });
    (fixture.componentInstance as unknown as { run(a: string): void }).run('edit');
    closed.next(undefined);
    await settle();
    expect(all('document-stale').length).toBe(1);
  });

  it('reloads after a new version was being sent when the dialog was closed: the server may have stored it', async () => {
    const closed = new Subject<boolean | undefined>();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => closed, componentInstance: { outdated: signal(null), sent: signal(true) } } as never);
    await show({ allowedActions: ['add_version'] });
    answer = () => of(documentDetail({ currentNumber: 2, lastNumber: 2 }));
    (fixture.componentInstance as unknown as { run(a: string): void }).run('add_version');
    closed.next(undefined);
    await settle();
    expect(text('document-version')).toBe('Version 2');
  });
});
