import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { taskQueryFromParams } from './task-query';
import { TasksApi } from './tasks.api';

describe('TasksApi', () => {
  it('sends the dashboard filters to the list and to the tab counts', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TasksApi);
    const http = TestBed.inject(HttpTestingController);
    const q = taskQueryFromParams({
      scope: 'all', status: 'todo,done', category: 'c1,c2', assignee: 'u1', overdue: 'true', unassigned: 'true', dueWithin: '0',
      completedFrom: '2026-10-01', completedTo: '2026-12-29',
    });

    api.list(q).subscribe();
    api.counts(q).subscribe();
    for (const path of ['/tasks', '/tasks/counts']) {
      const { params } = http.expectOne((r) => r.url.endsWith(path)).request;
      expect(params.get('scope')).toBe(path === '/tasks' ? 'all' : null);
      const sent = Object.fromEntries(params.keys().filter((k) => !['scope', 'page', 'pageSize'].includes(k)).map((k) => [k, params.get(k)]));
      expect(sent).toEqual({
        status: 'todo,done', categoryId: 'c1,c2', assigneeId: 'u1', overdue: 'true', unassigned: 'true', dueWithin: '0',
        completedFrom: '2026-10-01', completedTo: '2026-12-29',
      });
    }
    http.verify();
  });
});
