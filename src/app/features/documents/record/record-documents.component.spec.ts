import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { documentRow, noPhotos } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { AttachmentItem } from '../../work-items/data/work-item.models';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { AttachmentsComponent } from '../../work-items/detail/sections/attachments.component';
import { AddDocumentComponent } from '../create/add-document.component';
import { DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import { RecordDocumentsComponent } from './record-documents.component';

const settle = async (f: ComponentFixture<unknown>) => { await f.whenStable(); f.detectChanges(); await f.whenStable(); };
const all = (f: ComponentFixture<unknown>, id: string) => [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];

describe('RecordDocumentsComponent', () => {
  const forRecord = vi.fn();

  const open = async (canAdd: boolean) => {
    const f = TestBed.createComponent(RecordDocumentsComponent);
    for (const [k, v] of Object.entries({ kind: 'task', recordId: 't1', reference: 'TSK-2026-0001', canAdd })) f.componentRef.setInput(k, v);
    await settle(f);
    return f;
  };

  beforeEach(() => {
    forRecord.mockReset().mockImplementation(() => of({ items: [documentRow({ archived: true })], total: 1 }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), noPhotos, { provide: DocumentsApi, useValue: { forRecord } }] });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'documents.create']));
  });

  it('lists the documents of the record, archived ones marked, and follows changes', async () => {
    const f = await open(false);
    expect(forRecord).toHaveBeenCalledWith('task', 't1');
    expect(all(f, 'record-document')[0].textContent).toMatch(/Lease agreement.*Archived/s);
    TestBed.inject(DocumentsStore).notifyChanged();
    expect(forRecord).toHaveBeenCalledTimes(2);
  });

  it('says when there are more documents than it shows', async () => {
    expect(all(await open(false), 'record-documents-more').length).toBe(0);
    forRecord.mockImplementation(() => of({ items: [documentRow()], total: 130 }));
    expect(all(await open(false), 'record-documents-more')[0].textContent).toContain('1 of 130');
  });

  it('does not say "no documents" when they could not be loaded', async () => {
    forRecord.mockImplementation(() => throwError(() => new Error('offline')));
    const f = await open(false);
    expect(all(f, 'record-documents')[0].textContent).not.toContain('No documents here yet');
    expect(all(f, 'record-documents-failed').length).toBe(1);
  });

  it('adds a document to this record only when the server allows it', async () => {
    expect(all(await open(false), 'record-new-document').length).toBe(0);
    all(await open(true), 'record-new-document')[0].click();
    expect(TestBed.inject(SidePanel).current()).toMatchObject({ component: AddDocumentComponent, inputs: { inPanel: true, task: 'TSK-2026-0001' }, fullPageQuery: { task: 'TSK-2026-0001' } });
  });
});

describe('"Save as document" on a file', () => {
  const file = (p: Partial<AttachmentItem>): AttachmentItem => ({
    id: 'f1', name: 'lease.pdf', kind: 'pdf', sizeBytes: 10, sha256: '', description: null, scanStatus: 'clean', uploadedBy: null, uploadedAt: '2026-12-20T09:00:00Z', canDownload: true,
    canPreview: true, canRename: false, canRemove: false, canRestore: false, removedAt: null, removedBy: null, removalReason: null, ...p,
  });
  let files: AttachmentItem[];

  const open = async (record: { kind: 'report'; reference: string } | null, permissions = ['documents.read', 'documents.create']) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), noPhotos, {
        provide: WorkItemsApi, useValue: {
          attachments: () => of({ items: files, canAttach: false, limits: { enabled: true, allowedExtensions: [], maxFileBytes: 1, maxFilesPerUpload: 1, maxActiveFiles: 1, quotaBytes: 1, usedBytes: 0, activeFiles: 1 } }),
        },
      }],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(permissions));
    const f = TestBed.createComponent(AttachmentsComponent);
    for (const [k, v] of Object.entries({ itemId: 'r1', compact: true, documentRecord: record })) f.componentRef.setInput(k, v);
    await settle(f);
    return f;
  };

  beforeEach(() => { files = [file({})]; });

  it('opens the add form with the record and the file', async () => {
    all(await open({ kind: 'report', reference: 'REP-2026-0001' }), 'file-save-as-document')[0].click();
    expect(TestBed.inject(SidePanel).current()).toMatchObject({ component: AddDocumentComponent, inputs: { inPanel: true, report: 'REP-2026-0001', attachment: 'f1' } });
  });

  it('is not offered on a closed record, without the permission, or for a file that waits for the virus scan', async () => {
    const record = { kind: 'report', reference: 'REP-2026-0001' } as const;
    expect(all(await open(null), 'file-save-as-document').length).toBe(0);
    TestBed.resetTestingModule();
    expect(all(await open(record, ['documents.read']), 'file-save-as-document').length).toBe(0);
    TestBed.resetTestingModule();
    files = [file({ scanStatus: 'pending' }), file({ id: 'f2', canDownload: false })];
    expect(all(await open(record), 'file-save-as-document').length).toBe(0);
  });
});
