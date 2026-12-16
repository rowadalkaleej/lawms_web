import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatShortDate } from '../../../core/util/format';
import { isoDay } from '../shared/period-picker.component';
import { KpiApi } from '../data/kpi.api';
import { TimeEntry, TimeEntryList } from '../data/kpi.models';
import { TimerStore } from './timer.store';

/** Time on a task (X12): the timer button, the entries table and a manual entry form. The running timer floats on every page. */
@Component({
  selector: 'lawms-task-time',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, IconComponent],
  template: `
    @if (list(); as l) {
      <div class="head">
        <span class="tot" data-testid="time-total">{{ t('time.total', { spent: hm(l.totalMinutes), est: l.estimatedHours ?? '—' }) }}</span>
        @if (l.canLog) {
          @if (runningHere()) {
            <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy()" (click)="stop()" data-testid="timer-stop-task"><lawms-icon name="pause" [size]="15" class="gap" />{{ t('time.stopSave') }}</button>
          } @else {
            <button mat-stroked-button type="button" [disabled]="busy()" (click)="start()" data-testid="timer-start"><lawms-icon name="play" [size]="15" class="gap" />{{ t('time.start') }}</button>
          }
          <button mat-button type="button" (click)="adding.set(!adding())" data-testid="time-add-toggle"><lawms-icon name="plus" [size]="15" class="gap" />{{ t('time.add') }}</button>
        }
      </div>
      @if (adding()) {
        <div class="add" data-testid="time-add">
          <label>{{ t('time.date') }}<input type="date" [max]="today" [ngModel]="date()" (ngModelChange)="date.set($event)" /></label>
          <label>{{ t('time.hours') }}<input type="number" min="0" max="24" step="0.25" [ngModel]="hours()" (ngModelChange)="hours.set($event)" data-testid="time-hours" /></label>
          <label class="grow">{{ t('time.note') }}<input maxlength="300" [ngModel]="note()" (ngModelChange)="note.set($event)" /></label>
          <button mat-flat-button type="button" [disabled]="busy() || !(hours() > 0)" (click)="add()" data-testid="time-save">{{ t('common.save') }}</button>
        </div>
      }
      <table class="tbl" data-testid="time-entries">
        <thead><tr><th>{{ t('time.date') }}</th><th>{{ t('time.duration') }}</th><th>{{ t('time.source') }}</th><th>{{ t('time.note') }}</th><th><span class="visually-hidden">{{ t('common.delete') }}</span></th></tr></thead>
        <tbody>
          @for (e of l.entries; track e.id) {
            <tr><td>{{ day(e.workDate) }}</td><td class="ltr-num">{{ e.minutes === null ? t('time.runningNow') : hm(e.minutes) }}</td><td>{{ t('time.sources.' + e.source) }}</td><td>{{ e.note ?? '—' }}</td>
              <td>@if (e.canEdit && e.minutes !== null) { <button type="button" class="ib" (click)="remove(e)" [attr.aria-label]="t('common.delete')"><lawms-icon name="x" [size]="14" /></button> }</td></tr>
          } @empty { <tr><td colspan="5" class="muted">{{ t('time.none') }}</td></tr> }
        </tbody>
      </table>
    } @else if (error()) { <p class="muted">{{ error() }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .tot { margin-inline-end: auto; font-size: 13.5px; color: var(--lawms-muted); }
    .gap { margin-inline-end: 6px; }
    .add { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; background: #f6f8fc; border-radius: 14px; padding: 10px; }
    .add label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--lawms-muted); }
    .add input { height: 36px; border: 1px solid #b8c4dd; border-radius: 10px; padding: 0 10px; font: inherit; }
    .grow { flex: 1; min-width: 160px; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 12.5px; padding: 6px; border-bottom: 1px solid var(--lawms-line); }
    .tbl td { padding: 8px 6px; border-bottom: 1px solid var(--lawms-line); }
    .ib { border: 0; background: none; cursor: pointer; color: var(--lawms-muted); display: inline-flex; padding: 4px; border-radius: 6px; }
    .muted { color: var(--lawms-muted); }
  `,
})
export class TaskTimeComponent {
  readonly taskId = input.required<string>();
  private readonly api = inject(KpiApi);
  private readonly timer = inject(TimerStore);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly list = signal<TimeEntryList | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly adding = signal(false);
  protected readonly today = isoDay(new Date());
  protected readonly date = signal(this.today);
  protected readonly hours = signal(1);
  protected readonly note = signal('');
  protected readonly runningHere = computed(() => this.timer.running()?.taskId === this.taskId());

  constructor() {
    effect(() => { this.timer.version(); void this.load(this.taskId()); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected day(v: string): string { return formatShortDate(v, this.language.lang()); }
  protected hm(min: number): string { return this.t('time.hm', { h: Math.floor(min / 60), m: min % 60 }); }

  protected async start(): Promise<void> { await this.run(() => this.timer.start(this.taskId())); }
  protected async stop(): Promise<void> { await this.run(() => this.timer.stop(this.taskId())); }
  protected async add(): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.addTime(this.taskId(), { workDate: this.date(), minutes: Math.round(Number(this.hours()) * 60), note: this.note().trim() || null }));
      this.adding.set(false);
      this.note.set('');
      this.timer.changed();
    });
  }
  protected async remove(e: TimeEntry): Promise<void> {
    await this.run(async () => { await firstValueFrom(this.api.removeTime(this.taskId(), e.id)); this.timer.changed(); });
  }

  private async run(fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    try { await fn(); } catch (e) { this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 }); } finally { this.busy.set(false); }
  }

  private async load(id: string): Promise<void> {
    try {
      this.list.set(await firstValueFrom(this.api.timeEntries(id)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
