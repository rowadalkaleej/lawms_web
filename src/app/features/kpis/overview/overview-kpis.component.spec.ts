import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { Lang, LanguageService } from '../../../core/i18n/language.service';
import { makeUser } from '../../../testing/fixtures';
import { taskQueryFromParams } from '../../tasks/data/task-query';
import { KpiApi } from '../data/kpi.api';
import { OverviewKpisComponent } from './overview-kpis.component';

describe('OverviewKpisComponent', () => {
  const overview = {
    load: { loadPoints: 5, capacity: 20, loadPercent: 25, loadLevel: 'light' }, dueSoon: 42, onTimeRate: { value: 90, base: 10, fewRecords: false },
    onTimeTarget: null, reviewsWaiting: 3, team: { overloaded: 1, overdueTotal: 17, reviewsWaiting: 2 }, myReportsInPreparation: null,
  };
  const days = (dueSoonDays: number) => of({ kpis: [], goodRatePercent: 85, warnRatePercent: 70, dueSoonDays });
  let fixture: ComponentFixture<OverviewKpisComponent>;
  const card = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  /** What the task list reads from the card's link. */
  const listQuery = (id: string) => taskQueryFromParams(Object.fromEntries(new URL(card(id).getAttribute('href')!, 'http://localhost').searchParams));

  const show = async (permissions: string[], definitions: Observable<unknown> = days(14), lang: Lang = 'en') => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: KpiApi, useValue: { overview: () => of(overview), definitions: () => definitions } }],
    });
    TestBed.inject(AuthStore).setUser(makeUser(permissions));
    TestBed.inject(LanguageService).set(lang);
    fixture = TestBed.createComponent(OverviewKpisComponent);
    await fixture.whenStable();
  };

  it("links the team's overdue tasks to everyone's overdue list", async () => {
    await show(['tasks.read', 'tasks.read_all']);
    expect(card('ov-overdue').tagName).toBe('A');
    expect(card('ov-overdue').getAttribute('href')).toBe('/tasks?scope=all&overdue=true');
    expect(card('ov-overdue').querySelector('strong')?.textContent).toBe('17');
    expect(listQuery('ov-overdue')).toMatchObject({ scope: 'all', overdue: true, dueWithin: undefined });
  });

  it.each([
    ['tasks.read only', ['tasks.read']],
    ['tasks.read_all without tasks.read', ['tasks.read_all']],
  ])("shows the team's overdue number without a link: %s", async (_, permissions) => {
    await show(permissions);
    expect(card('ov-overdue').tagName).toBe('DIV');
    expect(card('ov-overdue').hasAttribute('href')).toBe(false);
    expect(card('ov-overdue').hasAttribute('tabindex')).toBe(false);
    expect(card('ov-overdue').querySelector('a')).toBeNull();
    expect(card('ov-overdue').textContent).toContain('Overdue tasks');
    expect(card('ov-overdue').querySelector('strong')?.textContent).toBe('17');
  });

  it('links the tasks due soon to my list with the days of the KPI settings', async () => {
    await show(['tasks.read'], days(14));
    expect(card('ov-due').tagName).toBe('A');
    expect(card('ov-due').getAttribute('href')).toBe('/tasks?dueWithin=14');
    expect(card('ov-due').querySelector('strong')?.textContent).toBe('42');
    expect(listQuery('ov-due')).toMatchObject({ scope: 'mine', overdue: undefined, dueWithin: 14 });
  });

  it.each([
    ['fail to load', throwError(() => new Error('down'))],
    ['are not there yet', NEVER],
  ])('shows the number due soon with neither link nor window when the definitions %s', async (_, definitions) => {
    await show(['tasks.read'], definitions);
    expect(card('ov-due').tagName).toBe('DIV');
    expect(card('ov-due').hasAttribute('href')).toBe(false);
    expect(card('ov-due').hasAttribute('tabindex')).toBe(false);
    expect(card('ov-due').querySelector('a')).toBeNull();
    expect(card('ov-due').querySelector('strong')?.textContent).toBe('42');
    expect(card('ov-due').querySelector('small')).toBeNull();
    expect(card('ov-due').textContent?.trim()).toBe('Due soon42');
  });

  it.each<[Lang, number, string]>([
    ['ar', 1, 'خلال يوم'], ['ar', 2, 'خلال يومين'], ['ar', 3, 'خلال 3 أيام'], ['ar', 10, 'خلال 10 أيام'], ['ar', 11, 'خلال 11 يومًا'],
    ['ar', 14, 'خلال 14 يومًا'], ['ar', 30, 'خلال 30 يومًا'],
    ['en', 1, 'Next day'], ['en', 2, 'Next two days'], ['en', 3, 'Next 3 days'], ['en', 14, 'Next 14 days'], ['en', 30, 'Next 30 days'],
  ])('says the window of the tasks due soon: %s, %i days', async (lang, n, text) => {
    await show(['tasks.read'], days(n), lang);
    expect(card('ov-due').querySelector('small')?.textContent).toBe(text);
  });
});
