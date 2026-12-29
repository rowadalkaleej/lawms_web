import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { documentMeta, documentRow, emptyPage, noPhotos } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { AddDocumentComponent } from '../create/add-document.component';
import { DocumentListItem } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentDetailComponent } from '../detail/document-detail.component';
import { DocumentsListComponent } from './documents-list.component';

describe('DocumentsListComponent', () => {
  const params = new BehaviorSubject<Record<string, string>>({});
  const list = vi.fn();
  let fixture: ComponentFixture<DocumentsListComponent>;

  const show = async (items: DocumentListItem[], query: Record<string, string> = {}) => {
    list.mockReset().mockImplementation(() => (items.length ? of({ items, page: 1, pageSize: 25, totalCount: items.length }) : emptyPage()));
    params.next(query);
    fixture = TestBed.createComponent(DocumentsListComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const drop = (files: File[]) => {
    const e = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: { files, types: ['Files'] } });
    find('documents-drop')!.dispatchEvent(e);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), noPhotos, { provide: ActivatedRoute, useValue: { queryParams: params } },
        { provide: DocumentsApi, useValue: { meta: () => of(documentMeta), counts: () => of({ all: 3, mine: 1 }), list } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'documents.create']));
  });

  it('shows the counts of both tabs and the state of each document next to its title', async () => {
    await show([documentRow({ confidentiality: 'restricted', onHold: true, approvedNumber: 1, link: { hidden: true } })]);
    expect(find('count-all')?.textContent).toBe('3');
    expect(find('count-mine')?.textContent).toBe('1');
    const row = find('document-row')!.textContent!;
    for (const t of ['DOC-2026-0001', 'Restricted', 'Legal hold', 'Approved: version 1', 'Version 2', "Linked to a record you can't open"]) expect(row).toContain(t);
  });

  it('explains documents and attachments while there is nothing, but not when a filter hides them', async () => {
    await show([]);
    expect(find('document-empty')?.textContent).toContain('No documents yet.');
    expect(find('document-empty-why')?.textContent).toMatch(/Files attached to a work item/);
    await show([], { onHold: 'true' });
    expect(find('document-empty')?.textContent).toContain('No documents match');
    expect(find('document-empty-why')).toBeNull();
  });

  it('asks for what the address says and keeps the rest when a tab is chosen', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await show([], { q: 'lease', page: '2' });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ tab: 'all', q: 'lease', page: 2 }));
    find('tab-mine')!.click();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ tab: 'mine', q: 'lease', page: null }) }));
  });

  it('opens a document in the side panel', async () => {
    await show([documentRow()]);
    find('document-row')!.querySelector('a')!.click();
    expect(TestBed.inject(SidePanel).current()).toMatchObject({ component: DocumentDetailComponent, inputs: { reference: 'DOC-2026-0001', inPanel: true } });
  });

  it('opens the add form with a file dropped on the list, one at a time', async () => {
    const panel = TestBed.inject(SidePanel);
    const file = new File(['x'], 'lease.pdf');
    await show([]);
    drop([file, file]);
    expect(panel.current()).toBeNull();
    drop([file]);
    expect(panel.current()).toMatchObject({ component: AddDocumentComponent, inputs: { inPanel: true, dropped: file } });
  });

  it('does not take files from someone who may not add documents', async () => {
    // The person's own permissions decide: `meta` stays in memory when someone else signs in on the same tab.
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read']));
    await show([]);
    expect(find('new-document')).toBeNull();
    drop([new File(['x'], 'lease.pdf')]);
    expect(TestBed.inject(SidePanel).current()).toBeNull();
  });
});
