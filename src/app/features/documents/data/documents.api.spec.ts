import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import { CreateDocumentRequest } from './document.models';
import { DocumentsApi } from './documents.api';

describe('DocumentsApi', () => {
  let api: DocumentsApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: '/api' }] });
    api = TestBed.inject(DocumentsApi);
    backend = TestBed.inject(HttpTestingController);
  });
  afterEach(() => backend.verify());

  it('sends only the filters that are set', () => {
    api.list({ tab: 'mine', linkedTo: 'none', onHold: true, archived: undefined, q: 'lease', page: 2, pageSize: 25 }).subscribe();
    const { params } = backend.expectOne((r) => r.url === '/api/documents').request;
    expect(params.keys().sort()).toEqual(['linkedTo', 'onHold', 'page', 'pageSize', 'q', 'tab']);
    expect(params.get('linkedTo')).toBe('none');
  });

  it('creates a document with its file in one request: the details as JSON and one file', async () => {
    const data: CreateDocumentRequest = {
      title: 'Lease', categoryId: 'c1', description: null, linkKind: null, linkId: null, note: null, confidentiality: 'restricted', audience: 'named', people: ['u2'], onlyMe: false,
    };
    const progress: number[] = [];
    api.create(data, new File(['x'], 'lease.pdf')).subscribe((e) => { if (e.type === HttpEventType.UploadProgress) progress.push(e.loaded); });
    const req = backend.expectOne('/api/documents');
    const form = req.request.body as FormData;
    expect(JSON.parse(form.get('data') as string)).toEqual(data);
    expect((form.get('file') as File).name).toBe('lease.pdf');
    expect(req.request.reportProgress).toBe(true);
    req.event({ type: HttpEventType.UploadProgress, loaded: 1, total: 2 });
    expect(progress).toEqual([1]);
    req.flush({ id: 'd1', reference: 'DOC-2026-0001', version: 1 });
  });

  it('says which version a new one is based on, and leaves an empty note out', () => {
    api.addVersion('d1', 2, null, new File(['x'], 'lease.pdf')).subscribe();
    const form = backend.expectOne('/api/documents/d1/versions').request.body as FormData;
    expect(form.get('basedOn')).toBe('2');
    expect(form.has('note')).toBe(false);
  });

  it('reads the documents of each kind of record from its own address', () => {
    for (const [kind, path] of [['work_item', 'work-items'], ['task', 'tasks'], ['report', 'reports'], ['correspondence', 'correspondence']] as const) {
      api.forRecord(kind, 'r1').subscribe();
      backend.expectOne(`/api/${path}/r1/documents`).flush([]);
    }
  });

  it('knows how many documents a record has beyond the first hundred', () => {
    const totals: number[] = [];
    api.forRecord('task', 'r1').subscribe((r) => totals.push(r.total));
    backend.expectOne('/api/tasks/r1/documents').flush([], { headers: { 'X-Total-Count': '130' } });
    api.forRecord('task', 'r1').subscribe((r) => totals.push(r.total));
    backend.expectOne('/api/tasks/r1/documents').flush([]);   // without the header: what was sent
    expect(totals).toEqual([130, 0]);
  });
});
