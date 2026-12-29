import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom, of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { noPhotos, personOption } from '../../../testing/document-fakes';
import { makeUser } from '../../../testing/fixtures';
import { DocumentsApi } from '../data/documents.api';
import { PickOption } from '../../../shared/person-picker/person-picker.component';
import { DocumentAudienceComponent } from './document-audience.component';

describe('DocumentAudienceComponent', () => {
  const people = vi.fn();
  const WI = { kind: 'work_item', id: 'w1', reference: 'WI-2026-0001' } as const;
  let fixture: ComponentFixture<DocumentAudienceComponent>;

  const open = async (inputs: Record<string, unknown>) => {
    fixture = TestBed.createComponent(DocumentAudienceComponent);
    await set({ level: 'restricted', implicitMe: true, ...inputs });
    return fixture.componentInstance;
  };
  const set = async (inputs: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(() => {
    people.mockReset().mockImplementation(() => of({ people: [personOption('u1', { onRecord: true }), personOption('u2', { onRecord: true }), personOption('u3')], recordPeople: 5 }));
    TestBed.configureTestingModule({ providers: [noPhotos, { provide: DocumentsApi, useValue: { people } }] });
    TestBed.inject(LanguageService).set('en');
    TestBed.inject(AuthStore).setUser(makeUser([]));
  });

  it('answers nothing for the person on a record', async () => {
    const c = await open({ record: WI });
    expect(c.audience()).toBeNull();
    expect(find('who-will-see')).toBeNull();
    find('audience-record')!.click();
    await set({});
    expect(c.audience()).toBe('record');
    expect(find('who-will-see')?.textContent).toContain('(5), and the department manager');
  });

  it('counts only named people who are not on the record already', async () => {
    const c = await open({ record: WI });
    c.audience.set('record');
    c.people.set([personOption('u2'), personOption('u3')]);
    await set({});
    expect(find('who-will-see')?.textContent).toContain('plus 1 named');
  });

  it('is for named people only without a record, and on a task that has no people of its own', async () => {
    expect((await open({})).audience()).toBe('named');
    people.mockImplementation(() => of({ people: [], recordPeople: 0 }));
    const c = await open({ record: { kind: 'task', id: 't1', reference: 'TSK-2026-0001' } });
    expect(c.audience()).toBe('named');
    expect(find('audience-record')).toBeNull();
  });

  it('asks again when the record changes', async () => {
    const c = await open({ record: WI });
    c.audience.set('record');
    await set({ record: { ...WI, id: 'w2', reference: 'WI-2026-0002' } });
    expect(c.audience()).toBeNull();
  });

  it('marks someone who can not be named, without the reason', async () => {
    people.mockImplementation(() => of({ people: [personOption('u4', { canBeNamed: false })], recordPeople: null }));
    const c = (await open({})) as unknown as { search(q: string): Observable<PickOption[]> };
    expect((await firstValueFrom(c.search('test')))[0].blocked).toBe(true);
  });
});
