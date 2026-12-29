import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { documentMeta } from '../../../testing/document-fakes';
import { DocumentsApi } from './documents.api';
import { DocumentsStore } from './documents.store';

describe('DocumentsStore', () => {
  const meta = vi.fn();
  let store: DocumentsStore;

  beforeEach(() => {
    meta.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: DocumentsApi, useValue: { meta } }] });
    store = TestBed.inject(DocumentsStore);
  });

  it('asks for meta once, also when two screens need it at the same time', async () => {
    meta.mockImplementation(() => of(documentMeta));
    await Promise.all([store.ensureMeta(), store.ensureMeta()]);
    await store.ensureMeta();
    expect(meta).toHaveBeenCalledTimes(1);
    expect(store.meta()?.canCreate).toBe(true);
    await store.ensureMeta(true);
    expect(meta).toHaveBeenCalledTimes(2);
  });

  it('stays empty when the person may not read documents, and asks again later', async () => {
    meta.mockImplementationOnce(() => throwError(() => new Error('403'))).mockImplementation(() => of(documentMeta));
    await expect(store.ensureMeta()).rejects.toThrow('403');
    expect(store.meta()).toBeNull();
    await store.ensureMeta();
    expect(store.meta()).not.toBeNull();
  });

  it('tells open lists what changed', () => {
    const seen: (string | null)[] = [];
    store.changed$.subscribe((r) => seen.push(r));
    store.notifyChanged('DOC-2026-0001');
    store.notifyChanged();
    expect(seen).toEqual(['DOC-2026-0001', null]);
  });
});
