import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatHijri, formatShortDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { LetterDetailComponent } from '../../correspondence/detail/letter-detail.component';
import { ReportDetailComponent } from '../../reports/detail/report-detail.component';
import { CalendarEntry, CalendarRange, NonWorkingEntry } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { TaskDetailComponent } from '../detail/task-detail.component';
import { TaskViewsComponent } from '../shared/task-views.component';
import {
  CALENDAR_VIEWS, CalendarState, CalendarView, ENTRY_KINDS, byDay, calendarParams, calendarStateFromParams, hourSpan, minutes, monthGrid, rangeOf, step, weekDays,
} from './calendar-grid';
import { EventFormComponent } from './event-form.component';

const HOUR_PX = 56;
const MONTH_CHIPS = 3;
/** Entries that stand for a date of a record say which date it is; tasks and events show their title. */
const ENTRY_LABEL: Partial<Record<CalendarEntry['kind'], string>> = {
  work_item: 'calendar.entry.workItemDue', report: 'calendar.entry.reportDue', correspondence: 'calendar.entry.replyDue',
};
const ENTRY_CLASS: Partial<Record<CalendarEntry['kind'], string>> = { work_item: 'wi', report: 'rp', correspondence: 'co' };

/**
 * Calendar (design rows 8–10): Month A (full grid with chips), Week A (time grid) and B (agenda) behind one
 * Month / Week / Agenda switch (owner's pick: both week views with a toggle). Tasks show on their due date, work
 * items on theirs, events on their day; non-working days are shaded. ?date and ?event deep-link (notifications).
 */
@Component({
  selector: 'lawms-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, TaskViewsComponent],
  templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.scss',
})
export class CalendarComponent {
  private readonly api = inject(TasksApi);
  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly VIEWS = CALENDAR_VIEWS;
  protected readonly KINDS = ENTRY_KINDS;
  protected readonly HOUR_PX = HOUR_PX;
  protected readonly MONTH_CHIPS = MONTH_CHIPS;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly today = computed(() => this.store.meta()?.today ?? new Date().toISOString().slice(0, 10));
  protected readonly state = computed(() => calendarStateFromParams(this.params(), this.today(), this.viewport.phone()));
  protected readonly range = signal<CalendarRange | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly canEveryone = computed(() => this.store.meta()?.canReadAll ?? false);
  protected readonly canCreate = computed(() => this.store.meta()?.canCreate ?? false);

  protected readonly days = computed(() => (this.state().view === 'month' ? monthGrid(this.state().date) : weekDays(this.state().date)));
  protected readonly weekHead = computed(() => weekDays('2026-12-13').map((d) => formatShortDate(d, this.language.lang(), { weekday: this.viewport.phone() ? 'narrow' : 'long' })));
  protected readonly entries = computed(() => byDay((this.range()?.entries ?? []).filter((e) => this.state().kinds.includes(e.kind))));
  protected readonly offDays = computed(() => new Map<string, NonWorkingEntry>((this.range()?.nonWorking ?? []).map((n) => [n.date, n])));
  protected readonly hours = computed(() => {
    const { first, last } = hourSpan(this.range()?.entries ?? []);
    return Array.from({ length: last - first }, (_, i) => first + i);
  });
  protected readonly title = computed(() => {
    const s = this.state();
    if (s.view === 'month') return formatShortDate(s.date, this.language.lang(), { month: 'long', year: 'numeric' });
    const d = weekDays(s.date);
    return `${formatShortDate(d[0], this.language.lang(), { day: 'numeric', month: 'short' })} – ${formatShortDate(d[6], this.language.lang(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  });
  protected readonly hijri = computed(() => formatHijri(this.state().view === 'month' ? `${this.state().date.slice(0, 7)}-15` : this.state().date, this.language.lang(), { month: 'long', year: 'numeric' }));
  private requestId = 0;
  private deepLinked = false;

  constructor() {
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const s = this.state();
      untracked(() => void this.load(s));
    });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.state()));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.state(), true));
  }

  protected go(patch: Partial<CalendarState>): void {
    const next = { ...this.state(), ...patch };
    void this.router.navigate([], { relativeTo: this.route, queryParams: calendarParams(next, this.today()) });
  }
  protected move(dir: 1 | -1): void { this.go({ date: step(this.state().view, this.state().date, dir) }); }
  protected setView(view: CalendarView): void { this.go({ view }); }
  protected toggleKind(k: string): void {
    const cur = this.state().kinds;
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    if (next.length) this.go({ kinds: next });
  }

  protected inMonth(d: string): boolean { return d.slice(0, 7) === this.state().date.slice(0, 7); }
  protected dayNum(d: string): string { return formatShortDate(d, this.language.lang(), { day: 'numeric' }); }
  protected dayLabel(d: string, weekday: 'long' | 'short' = 'long'): string { return formatShortDate(d, this.language.lang(), { weekday }); }
  protected off(d: string): NonWorkingEntry | undefined { return this.offDays().get(d); }
  protected offLabel(n: NonWorkingEntry | undefined): string { return n && !n.weekend ? this.language.pick(n.labelAr, n.labelEn) : ''; }
  protected list(d: string): CalendarEntry[] { return this.entries().get(d) ?? []; }
  protected allDay(d: string): CalendarEntry[] { return this.list(d).filter((e) => !e.start); }
  protected timed(d: string): CalendarEntry[] { return this.list(d).filter((e) => !!e.start); }
  protected top(e: CalendarEntry): number { return ((minutes(e.start) ?? 0) - this.hours()[0] * 60) * (HOUR_PX / 60); }
  protected height(e: CalendarEntry): number {
    const s = minutes(e.start) ?? 0;
    const en = minutes(e.end) ?? s + 60;
    return Math.max(24, (en - s) * (HOUR_PX / 60) - 2);
  }
  protected hh(t: string | null): string { return t ? t.slice(0, 5) : ''; }
  protected hourText(h: number): string { return `${String(h).padStart(2, '0')}:00`; }

  protected label(e: CalendarEntry): string {
    const key = ENTRY_LABEL[e.kind];
    return key ? this.language.t(key, { reference: e.reference ?? '', title: e.title }) : e.title;
  }
  protected cls(e: CalendarEntry): string {
    const t = e.kind === 'event' ? `ev ev-${e.type}` : ENTRY_CLASS[e.kind] ?? 'tk';
    return `${t}${e.overdue ? ' late' : ''}${e.cancelled ? ' cancelled' : ''}${e.status === 'done' ? ' done' : ''}`;
  }

  protected openEntry(e: CalendarEntry): void {
    if (e.kind === 'task' && e.reference) {
      this.panel.open({ component: TaskDetailComponent, inputs: { reference: e.reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', e.reference] });
    } else if (e.kind === 'work_item' && e.reference) {
      void this.router.navigate(['/work-items', e.reference]);
    } else if (e.kind === 'report' && e.reference) {
      this.panel.open({ component: ReportDetailComponent, inputs: { reference: e.reference, inPanel: true }, title: 'reports.panelTitle', fullPageUrl: ['/reports', e.reference] });
    } else if (e.kind === 'correspondence' && e.reference) {
      this.panel.open({ component: LetterDetailComponent, inputs: { reference: e.reference, inPanel: true }, title: 'correspondence.panelTitle', fullPageUrl: ['/correspondence', e.reference] });
    } else if (e.kind === 'event') {
      this.openEvent(e.id);
    }
  }
  protected openEvent(id: string): void {
    this.panel.open({ component: EventFormComponent, inputs: { id, inPanel: true }, title: 'calendar.event.title', fullPageUrl: ['/calendar/events', id] });
  }
  protected newEvent(day: string | null = null): void {
    if (!this.canCreate()) return;
    const d = day ?? (this.state().date >= this.today() ? this.state().date : this.today());
    if (this.viewport.phone()) { void this.router.navigate(['/calendar/new'], { queryParams: { date: d } }); return; }
    this.panel.open({ component: EventFormComponent, inputs: { day: d, inPanel: true }, title: 'calendar.event.new', fullPageUrl: ['/calendar/new'] });
  }
  protected isOpen(e: CalendarEntry): boolean { return (e.kind === 'event' ? this.panel.isOpen('id', e.id) : !!e.reference && this.panel.isOpen('reference', e.reference)); }
  protected showDay(d: string): void { this.go({ view: 'week', date: d }); }

  private async load(s: CalendarState, quiet = false): Promise<void> {
    const id = ++this.requestId;
    const { from, to } = rangeOf(s.view, s.date);
    if (!quiet) this.loading.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(this.api.calendar(from, to, s.scope));
      if (id === this.requestId) this.range.set(r);
      if (s.event && !this.deepLinked) { this.deepLinked = true; this.openEvent(s.event); }
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
