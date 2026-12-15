import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../http/api-base-url';
import { problemInterceptor } from '../http/problem.interceptor';
import { LanguageService } from '../i18n/language.service';
import { LookupBundle } from './lookups.api';
import { LookupLabelPipe } from './lookup-label.pipe';
import { LookupsStore } from './lookups.store';

const bundle: LookupBundle = {
  lists: { task_types: [{ id: '1', code: 'review', nameEn: 'Review', nameAr: 'مراجعة', color: null, sortOrder: 1, isSystem: true, isActive: true }] },
  system: { priorities: [{ code: 'high', nameEn: 'High', nameAr: 'عالية', color: '#D9861C', order: 3 }] },
  listsMeta: [{ key: 'task_types', nameEn: 'Task types', nameAr: 'أنواع المهام' }],
  version: 'v1',
};

@Component({ imports: [LookupLabelPipe], template: `<span>{{ code() | lookupLabel: 'task_types' }}</span>` })
class HostComponent { readonly code = signal('review'); }

describe('LookupsStore', () => {
  let store: LookupsStore;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([problemInterceptor])), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: '/api' }],
    });
    store = TestBed.inject(LookupsStore);
    backend = TestBed.inject(HttpTestingController);
    TestBed.inject(LanguageService).set('en');
  });

  it('loads once, labels list and system values, and shows unknown (inactive) codes as is', async () => {
    const first = store.ensure();
    backend.expectOne('/api/lookups').flush(bundle, { headers: { ETag: '"v1"' } });
    await first;
    await store.ensure();
    backend.expectNone('/api/lookups');
    expect(store.label('task_types', 'review')).toBe('Review');
    expect(store.label('priorities', 'high')).toBe('High');
    expect(store.label('task_types', 'old_type')).toBe('old_type');
    expect(store.label('task_types', null)).toBe('');
  });

  it('revalidates with the ETag and keeps the bundle on 304', async () => {
    const first = store.refresh();
    backend.expectOne('/api/lookups').flush(bundle);
    await first;
    const again = store.refresh();
    const req = backend.expectOne('/api/lookups');
    expect(req.request.headers.get('If-None-Match')).toBe('"v1"');
    req.flush(null, { status: 304, statusText: 'Not Modified' });
    await again;
    expect(store.items('task_types').length).toBe(1);
  });

  it('the pipe follows the language', async () => {
    const first = store.refresh();
    backend.expectOne('/api/lookups').flush(bundle);
    await first;
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('Review');
    TestBed.inject(LanguageService).set('ar');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent.trim()).toBe('مراجعة');
  });
});
