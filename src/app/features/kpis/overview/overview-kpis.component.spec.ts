import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { makeUser } from '../../../testing/fixtures';
import { KpiApi } from '../data/kpi.api';
import { OverviewKpisComponent } from './overview-kpis.component';

describe('OverviewKpisComponent', () => {
  const overview = {
    load: { loadPoints: 4, capacity: 20, loadPercent: 20, loadLevel: 'light' }, dueSoon: 3, dueSoonDays: 12,
    onTimeRate: { value: null, base: 0, fewRecords: false }, onTimeTarget: null, reviewsWaiting: 0,
    team: { overloaded: 1, overdueTotal: 9, reviewsWaiting: 2 },
  };
  let fixture: ComponentFixture<OverviewKpisComponent>;
  const find = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

  const show = async (permissions: string[]) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: KpiApi, useValue: { overview: () => of(overview), definitions: () => of({ kpis: [] }) } },
      ],
    });
    TestBed.inject(AuthStore).setUser(makeUser(permissions));
    TestBed.inject(LanguageService).set('en');
    fixture = TestBed.createComponent(OverviewKpisComponent);
    await fixture.whenStable();
  };

  it('counts and opens the tasks due within the days of the KPI setting', async () => {
    await show(['tasks.read']);
    expect(find('ov-due')?.getAttribute('href')).toBe('/tasks?dueWithin=12');
    expect(find('ov-due')?.querySelector('small')?.textContent).toBe('Days ahead: 12');
    TestBed.inject(LanguageService).set('ar');
    await fixture.whenStable();
    expect(find('ov-due')?.querySelector('small')?.textContent).toBe('الأيام القادمة: 12');
  });

  it("opens everyone's overdue tasks for people who may read them", async () => {
    await show(['tasks.read', 'tasks.read_all']);
    expect(find('ov-team-overdue')?.querySelector('strong')?.textContent).toBe('9');
    expect(find('ov-team-overdue')?.getAttribute('href')).toBe('/tasks?scope=all&overdue=true');
  });

  it.each(['tasks.read', 'tasks.read_all'])("shows the team's overdue number without a link to people with only %s", async (permission) => {
    await show([permission]);
    const card = find('ov-team-overdue')!;
    expect(card.querySelector('strong')?.textContent).toBe('9');
    expect(card.matches('a, [href]')).toBe(false);
    expect(card.querySelector('a')).toBeNull();
    expect(card.tabIndex).toBe(-1);
  });
});
