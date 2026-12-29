import { HttpEventType, HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError } from '../../../core/http/api-error';
import { LanguageService } from '../../../core/i18n/language.service';
import { documentMeta, noPhotos, personOption } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { CreateDocumentRequest, DocumentAudience, PersonOption } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { AddDocumentComponent } from './add-document.component';

interface Inside {
  file: { set(f: File | null): void; (): File | null }; categoryId: { set(v: string): void }; audience: { set(v: DocumentAudience | null): void }; people: { set(v: PersonOption[]): void };
  onlyMe: { set(v: boolean): void }; unpicked: { set(v: boolean): void }; title(): string; setTitle(v: string): void; setLevel(l: string): void; canSave(): boolean; save(): Promise<void>;
}
const pdf = (name = 'Lease agreement.pdf') => new File(['x'], name);

describe('AddDocumentComponent', () => {
  const create = vi.fn();
  const createFromAttachment = vi.fn();
  let level: 'internal' | 'restricted';
  let fixture: ComponentFixture<AddDocumentComponent>;

  const open = async (inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(AddDocumentComponent);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    await settle();
    return fixture.componentInstance as unknown as Inside;
  };
  const settle = async () => { await fixture.whenStable(); fixture.detectChanges(); await fixture.whenStable(); };
  const el = () => fixture.nativeElement as HTMLElement;
  const find = (id: string) => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const sent = () => create.mock.calls[0][0] as CreateDocumentRequest;

  beforeEach(() => {
    level = 'internal';
    create.mockReset().mockImplementation(() => of({ type: HttpEventType.UploadProgress, loaded: 1, total: 1 }, new HttpResponse({ body: { id: 'd1', reference: 'DOC-2026-0001', version: 1 } })));
    createFromAttachment.mockReset().mockImplementation(() => of({ id: 'd1', reference: 'DOC-2026-0001', version: 1 }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), noPhotos,
        { provide: DocumentsApi, useValue: { meta: () => of(documentMeta), people: () => of({ people: [personOption('u1', { onRecord: true })], recordPeople: 5 }), create, createFromAttachment } },
        {
          provide: WorkItemsApi, useValue: {
            get: (reference: string) => of(new HttpResponse({ body: { id: 'w1', reference, title: 'Lease of branch 2', confidentiality: level } })),
            attachments: () => of({ items: [{ id: 'f1', name: 'Signed lease.pdf', removedAt: null }] }),
          },
        },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'documents.create', 'work_items.read']));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('fills the title from the file until the person types one', async () => {
    const c = await open({ inPanel: true, dropped: pdf() });
    expect(c.title()).toBe('Lease agreement');
    c.file.set(pdf('Other.pdf'));
    expect(c.title()).toBe('Other');
    c.setTitle('My title');
    c.file.set(pdf());
    expect(c.title()).toBe('My title');
  });

  it('preselects no level without a link, and saves only once it is chosen', async () => {
    const c = await open({ dropped: pdf() });
    c.categoryId.set('c1');
    await settle();
    expect(el().querySelectorAll('.level[aria-checked="true"]').length).toBe(0);
    expect(c.canSave()).toBe(false);
    c.setLevel('internal');
    await settle();
    expect(c.canSave()).toBe(true);
    expect(find('who-will-see')?.textContent).toContain('Everyone who reads documents');
    await c.save();
    expect(sent()).toMatchObject({ title: 'Lease agreement', linkKind: null, confidentiality: 'internal', audience: null, people: [], onlyMe: false });
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/documents', 'DOC-2026-0001'], expect.anything());
  });

  it('asks who a restricted document is for before it can be saved', async () => {
    const c = await open({ dropped: pdf() });
    c.categoryId.set('c1');
    c.setLevel('restricted');
    await settle();
    expect(find('audience-record')).toBeNull();
    expect(find('audience-only-me')).not.toBeNull();
    expect(c.canSave()).toBe(false);
    c.onlyMe.set(true);
    await settle();
    expect(c.canSave()).toBe(true);
    expect(find('who-will-see')?.textContent).toContain('Only you, and the department manager');
    c.people.set([personOption('u2')]);
    await settle();
    expect(find('who-will-see')?.textContent).toContain('Only 2 named people, and the department manager');
  });

  it('fixes the level on a restricted record and names its people', async () => {
    level = 'restricted';
    const c = await open({ workItem: 'WI-2026-0001', dropped: pdf() });
    c.categoryId.set('c1');
    await settle();
    expect(find('document-level-fixed')).not.toBeNull();
    expect(find('document-level-internal')).toBeNull();
    expect(c.canSave()).toBe(false);
    c.audience.set('record');
    await settle();
    expect(find('who-will-see')?.textContent).toMatch(/Only the people on \u2066WI-2026-0001\u2069 \(5\), and the department manager/);
    await c.save();
    expect(sent()).toMatchObject({ linkKind: 'work_item', linkId: 'w1', confidentiality: 'restricted', audience: 'record' });
  });

  it('keeps everything typed when the file is refused, and shows the reason', async () => {
    create.mockImplementation(() => throwError(() => new ApiError(400, 'Attachment.Infected')));
    const c = await open({ dropped: pdf() });
    c.categoryId.set('c1');
    c.setTitle('Typed title');
    c.setLevel('internal');
    await c.save();
    await settle();
    expect(find('create-error')?.textContent).toContain('virus check');
    expect(c.title()).toBe('Typed title');
    expect(c.file()?.name).toBe('Lease agreement.pdf');
    expect(c.canSave()).toBe(true);
  });

  it('is not saved while a link was typed but not picked', async () => {
    const c = await open({ dropped: pdf() });
    c.categoryId.set('c1');
    c.setLevel('internal');
    expect(c.canSave()).toBe(true);
    c.unpicked.set(true);
    expect(c.canSave()).toBe(false);
  });

  it('saves a copy of a file of the record without uploading it', async () => {
    const c = await open({ workItem: 'WI-2026-0001', attachment: 'f1' });
    expect(find('document-source')?.textContent).toContain('Signed lease.pdf');
    expect(find('document-file-input')).toBeNull();
    expect(c.title()).toBe('Signed lease');
    c.categoryId.set('c1');
    await c.save();
    expect(create).not.toHaveBeenCalled();
    expect(createFromAttachment).toHaveBeenCalledWith(expect.objectContaining({ attachmentKind: 'work_item', attachmentId: 'f1', linkKind: 'work_item', linkId: 'w1', confidentiality: 'internal' }));
  });

  it('says that the file is gone when it was removed meanwhile', async () => {
    const c = await open({ workItem: 'WI-2026-0001', attachment: 'f9' });
    c.categoryId.set('c1');
    expect(find('create-error')?.textContent).toContain('The file no longer exists.');
    expect(c.canSave()).toBe(false);
  });
});
