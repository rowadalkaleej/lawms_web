import { TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom, of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { makeUser } from '../../../testing/fixtures';
import { CorrespondenceApi } from '../../correspondence/data/correspondence.api';
import { ReportsApi } from '../../reports/data/reports.api';
import { TasksApi } from '../../tasks/data/tasks.api';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { DocumentLinkKind, DocumentRecordPick } from '../data/document.models';
import { DocumentRecordPickerComponent } from './record-picker.component';

interface Inside { kinds: DocumentLinkKind[]; find(kind: DocumentLinkKind, q: string): Observable<DocumentRecordPick[]>; onInput(v: string): void; pick(r: DocumentRecordPick): void; }

describe('DocumentRecordPickerComponent', () => {
  const task = (id: string, status: string) => ({ id, reference: `TSK-${id}`, title: id, status, isArchived: false, confidentiality: 'internal' });
  const tasks = vi.fn(({ scope }: { scope: string }) => of({ items: scope === 'mine' ? [task('1', 'todo'), task('2', 'done')] : [task('1', 'todo'), task('3', 'in_progress')] }));

  const open = async (...permissions: string[]) => {
    tasks.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: WorkItemsApi, useValue: {} }, { provide: TasksApi, useValue: { list: tasks } },
        { provide: ReportsApi, useValue: { list: () => of({ items: [{ id: 'r1', reference: 'REP-1', title: 'A', status: 'cancelled', effectiveLevel: 'internal' }, { id: 'r2', reference: 'REP-2', title: 'B', status: 'issued', effectiveLevel: 'restricted' }] }) } },
        { provide: CorrespondenceApi, useValue: {} },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser(permissions));
    const fixture = TestBed.createComponent(DocumentRecordPickerComponent);
    await fixture.whenStable();
    return { fixture, c: fixture.componentInstance as unknown as Inside };
  };

  it('offers only the kinds of record the person may read', async () => {
    expect((await open('tasks.read', 'reports.read')).c.kinds).toEqual(['task', 'report']);
  });

  it('offers open records only, with the level that counts', async () => {
    const { c } = await open('tasks.read', 'reports.read');
    expect(await firstValueFrom(c.find('report', 'x'))).toEqual([{ kind: 'report', id: 'r2', reference: 'REP-2', title: 'B', level: 'restricted' }]);
    expect((await firstValueFrom(c.find('task', 'x'))).map((r) => r.id)).toEqual(['1', '3']);
    expect(tasks.mock.calls.map(([q]) => q.scope)).toEqual(['mine', 'my_items', 'created']);
  });

  it('searches all tasks with the permission for it', async () => {
    const { c } = await open('tasks.read', 'tasks.read_all');
    await firstValueFrom(c.find('task', 'x'));
    expect(tasks.mock.calls.map(([q]) => q.scope)).toEqual(['all']);
  });

  it('says that a typed link was not picked until it is picked or cleared', async () => {
    const { fixture, c } = await open('reports.read');
    c.onInput('REP');
    expect(fixture.componentInstance.unpicked()).toBe(true);
    c.onInput('');
    expect(fixture.componentInstance.unpicked()).toBe(false);
    c.onInput('REP');
    c.pick({ kind: 'report', id: 'r2', reference: 'REP-2', title: 'B', level: 'restricted' });
    expect(fixture.componentInstance.unpicked()).toBe(false);
    expect(fixture.componentInstance.record()?.reference).toBe('REP-2');
  });
});
