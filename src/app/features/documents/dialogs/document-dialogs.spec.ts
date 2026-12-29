import { HttpResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError } from '../../../core/http/api-error';
import { LanguageService } from '../../../core/i18n/language.service';
import { documentDetail, documentMeta, documentVersion, noPhotos, person, personOption } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { DocumentAudience, DocumentDetail, DocumentRecordPick, PersonOption } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import {
  DocumentDeleteDialogComponent, DocumentLevelDialogComponent, DocumentLinkDialogComponent, DocumentPeopleDialogComponent, DocumentVersionDialogComponent,
} from './document-dialogs';

interface Setter<T> { set(v: T): void; (): T; }
interface Inside {
  file: Setter<File | null>; reason: Setter<string>; audience: Setter<DocumentAudience | null>; people: Setter<PersonOption[]>; onlyMe: Setter<boolean>;
  record: Setter<DocumentRecordPick | null>; confirm: Setter<string>; password: Setter<string>; valid(): boolean; ready(): boolean; ok(): Promise<void> | void;
}

describe('document dialogs', () => {
  const close = vi.fn();
  const api = {
    meta: () => of(documentMeta), people: () => of({ people: [], recordPeople: 4 }), get: vi.fn(), addVersion: vi.fn(), setPeople: vi.fn(), changeLevel: vi.fn(), link: vi.fn(),
    deletePreview: vi.fn(), delete: vi.fn(),
  };
  let fixture: ComponentFixture<unknown>;

  const settle = async () => { await fixture.whenStable(); fixture.detectChanges(); await fixture.whenStable(); };
  const open = async <T>(component: Type<T>, doc: Partial<DocumentDetail>, permissions: string[] = []) => {
    TestBed.configureTestingModule({
      providers: [noPhotos, { provide: MAT_DIALOG_DATA, useValue: documentDetail(doc) }, { provide: MatDialogRef, useValue: { close } }, { provide: DocumentsApi, useValue: api }],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(['documents.read', 'documents.create', ...permissions]));
    fixture = TestBed.createComponent(component);
    await settle();
    return fixture.componentInstance as unknown as Inside;
  };
  const text = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;

  beforeEach(() => {
    close.mockReset();
    for (const f of [api.addVersion, api.setPeople, api.changeLevel, api.link, api.delete]) f.mockReset().mockImplementation(() => of(new HttpResponse({ body: { number: 2, version: 8 } })));
  });

  describe('new version', () => {
    it('says which version it becomes, counting withdrawn ones', async () => {
      const c = await open(DocumentVersionDialogComponent, { currentNumber: 1, lastNumber: 2 });
      expect(text('next-version')).toContain('This becomes version 3');
      c.file.set(new File(['x'], 'a.pdf'));
      await c.ok();
      expect(api.addVersion).toHaveBeenCalledWith('d1', 2, null, expect.any(File));
      expect(close).toHaveBeenCalledWith(true);
    });

    it('keeps the file when someone was faster, says who added which version, and builds on it next time', async () => {
      api.addVersion.mockImplementationOnce(() => throwError(() => new ApiError(409, 'Document.VersionOutdated', {}, { number: 2, name: 'Test Lead' })));
      api.get.mockReset().mockImplementation(() => of(documentDetail({ lastNumber: 2, versions: [documentVersion(2), documentVersion(1)] })));
      const c = await open(DocumentVersionDialogComponent, { lastNumber: 1 });
      const file = new File(['x'], 'mine.pdf');
      c.file.set(file);
      await c.ok();
      await settle();
      expect(close).not.toHaveBeenCalled();
      expect(c.file()).toBe(file);
      expect(text('version-outdated')).toContain('Test Lead added version 2 in the meantime.');
      expect(text('version-look')).toContain('Look at version 2');
      expect(text('next-version')).toContain('This becomes version 3');
      await c.ok();
      expect(api.addVersion).toHaveBeenLastCalledWith('d1', 2, null, file);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('keeps the file when the same one is sent again', async () => {
      api.addVersion.mockImplementation(() => throwError(() => new ApiError(409, 'Document.SameFile')));
      const c = await open(DocumentVersionDialogComponent, {});
      c.file.set(new File(['x'], 'a.pdf'));
      await c.ok();
      await settle();
      expect(text('version-error')).toContain('identical to the current version');
      expect(c.file()).not.toBeNull();
    });
  });

  describe('people', () => {
    const restricted: Partial<DocumentDetail> = { confidentiality: 'restricted', ownConfidentiality: 'restricted', audience: 'named', people: [person('u2'), person('u3')] };

    it('saves the complete list once something changed', async () => {
      const c = await open(DocumentPeopleDialogComponent, restricted);
      expect(c.valid()).toBe(false);
      c.people.set([...c.people(), personOption('u4')]);
      expect(c.valid()).toBe(true);
      await c.ok();
      expect(api.setPeople).toHaveBeenCalledWith('d1', { audience: 'named', people: ['u2', 'u3', 'u4'], reason: null, version: 7 });
    });

    it('needs a reason to remove the person who added it, which only the department manager can', async () => {
      const c = await open(DocumentPeopleDialogComponent, restricted, ['records.full_access']);
      c.people.set([personOption('u3')]);
      await settle();
      expect(c.valid()).toBe(false);
      c.reason.set('Left the case');
      expect(c.valid()).toBe(true);
    });

    it('never singles anyone out on an internal document', async () => {
      const c = await open(DocumentPeopleDialogComponent, {});
      c.people.set([...c.people(), personOption('u4')]);
      await c.ok();
      expect(api.setPeople).toHaveBeenCalledWith('d1', expect.objectContaining({ audience: 'record', people: ['u2', 'u4'] }));
    });

    it('keeps "the record\'s people" on a record this person can not open', async () => {
      const c = await open(DocumentPeopleDialogComponent, { ...restricted, audience: 'record', link: { hidden: true } });
      expect(c.audience()).toBe('record');
      expect(text('audience-record')).not.toBeNull();
    });
  });

  describe('level and link', () => {
    it('asks who it is for when a document becomes restricted', async () => {
      const c = await open(DocumentLevelDialogComponent, { createdBy: person('u1'), people: [person('u1')], link: { kind: 'work_item', id: 'w1', reference: 'WI-2026-0001', title: 'Lease' } });
      expect(c.valid()).toBe(false);
      c.audience.set('record');
      expect(c.valid()).toBe(true);
      await c.ok();
      expect(api.changeLevel).toHaveBeenCalledWith('d1', expect.objectContaining({ confidentiality: 'restricted', audience: 'record', people: ['u1'] }));
    });

    it('needs a reason to lower it', async () => {
      const c = await open(DocumentLevelDialogComponent, { confidentiality: 'restricted', ownConfidentiality: 'restricted', audience: 'named' });
      expect(c.valid()).toBe(false);
      c.reason.set('Published');
      await c.ok();
      expect(api.changeLevel).toHaveBeenCalledWith('d1', { confidentiality: 'internal', reason: 'Published', version: 7 });
    });

    it('warns and asks who it is for only when an internal document goes on a restricted record', async () => {
      const pick = (level: 'internal' | 'restricted'): DocumentRecordPick => ({ kind: 'work_item', id: 'w1', reference: 'WI-2026-0001', title: 'Lease', level });
      const c = await open(DocumentLinkDialogComponent, { createdBy: person('u1'), people: [person('u1')] });
      c.record.set(pick('internal'));
      await settle();
      expect(text('link-restricts')).toBeNull();
      expect(c.valid()).toBe(true);
      c.record.set(pick('restricted'));
      await settle();
      expect(text('link-restricts')).toContain('becomes restricted');
      expect(c.valid()).toBe(false);
      c.audience.set('named');
      c.onlyMe.set(true);
      expect(c.valid()).toBe(true);
      await c.ok();
      expect(api.link).toHaveBeenCalledWith('d1', { linkKind: 'work_item', linkId: 'w1', version: 7, audience: 'named', people: ['u1'], onlyMe: true });
    });
  });

  describe('delete', () => {
    const preview = { versions: 2, sizeBytes: 300, deleteAvailableFrom: '2020-01-01', legalHold: null };
    const fill = (c: Inside) => { c.reason.set('No longer needed'); c.confirm.set('doc-2026-0001'); c.password.set('secret'); };

    it('says what is destroyed and needs a reason, the reference and the password', async () => {
      api.deletePreview.mockReset().mockImplementation(() => of(preview));
      const c = await open(DocumentDeleteDialogComponent, {});
      expect(text('delete-preview')).toContain('(2,');
      expect(c.ready()).toBe(false);
      fill(c);
      expect(c.ready()).toBe(true);
      c.confirm.set('DOC-2026-0002');
      expect(c.ready()).toBe(false);
    });

    it('says why it is not possible: a legal hold, or too early', async () => {
      api.deletePreview.mockReset().mockImplementation(() => of({ ...preview, legalHold: { by: person('u3', 'Test Manager'), atUtc: '2026-12-21T09:00:00Z', reason: 'Evidence' } }));
      const c = await open(DocumentDeleteDialogComponent, {});
      expect(text('delete-blocked')).toMatch(/legal hold.*Test Manager.*Evidence/);
      fill(c);
      expect(c.ready()).toBe(false);
      TestBed.resetTestingModule();
      api.deletePreview.mockImplementation(() => of({ ...preview, deleteAvailableFrom: '2999-01-01' }));
      await open(DocumentDeleteDialogComponent, {});
      expect(text('delete-blocked')).toContain('It can be deleted from');
    });
  });

  it('remembers a conflict, so the page behind can say that it is out of date', async () => {
    api.changeLevel.mockImplementation(() => throwError(() => new ApiError(409, 'Document.Concurrency')));
    const c = await open(DocumentLevelDialogComponent, { confidentiality: 'restricted', ownConfidentiality: 'restricted', audience: 'named' });
    c.reason.set('No longer private');
    await c.ok();
    await settle();
    expect((c as unknown as { conflict(): boolean }).conflict()).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('remembers that a new version was sent, also when it failed', async () => {
    api.addVersion.mockImplementation(() => throwError(() => new ApiError(409, 'Document.SameFile')));
    const c = await open(DocumentVersionDialogComponent, {});
    expect((c as unknown as { sent(): boolean }).sent()).toBe(false);
    c.file.set(new File(['x'], 'a.pdf'));
    await c.ok();
    expect((c as unknown as { sent(): boolean }).sent()).toBe(true);
  });
});
