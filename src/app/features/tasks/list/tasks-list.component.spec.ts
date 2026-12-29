import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { LookupsApi } from '../../../core/lookups/lookups.api';
import { noPhotos } from '../../../testing/document-fakes';
import { TasksApi } from '../data/tasks.api';
import { TasksListComponent } from './tasks-list.component';

describe('TasksListComponent', () => {
  const params = new BehaviorSubject<Record<string, string>>({});
  const assignee = { id: 'u1', fullNameEn: 'Test Doer', fullNameAr: 'المنجز', gender: null, photoVersion: null };
  const task = {
    id: 't1', reference: 'TSK-2026-00001', title: 'Draft the notice', status: 'todo', priority: 'medium', assignee, workItem: null, confidentiality: 'internal',
    type: { id: 'y1', code: 'memo', nameEn: 'Memo', nameAr: 'مذكرة', color: null, isActive: true }, dueDate: null, overdue: false,
    checklist: { done: 0, total: 0 }, openSubtasks: 0, recurring: false, releaseAt: null, isArchived: false,
  };
  let fixture: ComponentFixture<TasksListComponent>;
  const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

  const show = async (canReadAll: boolean, query: Record<string, string>) => {
    params.next(query);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), noPhotos,
        { provide: ActivatedRoute, useValue: { queryParams: params, snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: LookupsApi, useValue: { bundle: () => of({ body: null }) } },
        { provide: TasksApi, useValue: {
          meta: () => of({ canReadAll, canCreate: false, types: [], today: '2026-12-29' }), counts: () => of({ mine: 1, all: canReadAll ? 1 : null }),
          list: () => of({ items: [task], page: 1, pageSize: 25, totalCount: 1 }),
        } },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    fixture = TestBed.createComponent(TasksListComponent);
    await fixture.whenStable();
    find('task-filters')!.click();
    await fixture.whenStable();
  };

  it('shows the filters of a dashboard link, with the name of the person', async () => {
    await show(true, { scope: 'all', overdue: 'true', dueWithin: '7', assignee: 'u1' });
    expect(find('task-filters')?.textContent).toContain('3');
    expect((find('filter-overdue') as HTMLInputElement).checked).toBe(true);
    expect((find('filter-unassigned') as HTMLInputElement).checked).toBe(false);
    expect((find('filter-due-within') as HTMLInputElement).value).toBe('7');
    expect(find('picked-person')?.textContent).toContain('Test Doer');
  });

  it("offers the assignee filter only to people who may read everyone's tasks", async () => {
    await show(false, {});
    expect(find('task-filter-panel')).not.toBeNull();
    expect(find('filter-assignee')).toBeNull();
  });
});
