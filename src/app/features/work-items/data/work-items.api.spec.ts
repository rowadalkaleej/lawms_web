import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { queryFromParams } from './list-state';
import { WorkItemsApi } from './work-items.api';

describe('WorkItemsApi', () => {
  it('sends the closing period to the list and to the tab counts', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(WorkItemsApi);
    const http = TestBed.inject(HttpTestingController);
    const q = queryFromParams({ tab: 'closed', status: 'closed', closedFrom: '2026-10-01', closedTo: '2026-12-29' });

    api.list(q).subscribe();
    api.counts(q).subscribe();
    for (const path of ['/work-items', '/work-items/counts']) {
      const { params } = http.expectOne((r) => r.url.endsWith(path)).request;
      expect(params.get('closedFrom')).toBe('2026-10-01');
      expect(params.get('closedTo')).toBe('2026-12-29');
      expect(params.getAll('status')).toEqual(['closed']);
    }
    http.verify();
  });
});
