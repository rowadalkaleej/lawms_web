import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime, formatShortDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { WorkItemListItem } from '../../work-items/data/work-item.models';
import { CHIPS } from '../../work-items/shared/chips';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { CalendarEventDetail, EventRequest, EventType, PersonOption } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { notOnItem } from '../dialogs/task-dialogs';
import { WorkItemPick } from '../create/create-task.component';

const TYPES: readonly EventType[] = ['meeting', 'follow_up', 'legal_date'];
const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '');
const time = (t: string) => (t ? `${t}:00` : null);

/**
 * A calendar event in the side panel (design row 10 A): one form to create or edit, the event's facts when the
 * person can only read it, and its actions (cancel; verify for the chosen verifier, dialog A2). A legal date needs a
 * second person to verify it: a verifier (holds reviews.perform, not the author) and the source of the date.
 */
@Component({
  selector: 'lawms-event-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.in-panel]': 'inPanel()' },
  imports: [
    FormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, RouterLink,
    TranslatePipe, IconComponent, PersonPickerComponent, ...CHIPS,
  ],
  template: `
    @if (!inPanel()) {
      <a class="back" routerLink="/calendar"><lawms-icon name="arrow" [size]="15" class="flip" />{{ 'calendar.title' | t }}</a>
      <h1>{{ (id() ? 'calendar.event.title' : 'calendar.event.new') | t }}</h1>
    }
    @if (loadError()) {
      <div class="lawms-alert error" role="alert" data-testid="event-error">{{ loadError() }}</div>
    } @else if (id() && !ev()) {
      <p class="muted">{{ 'common.loading' | t }}</p>
    } @else {
      <div class="body" [class.lawms-card]="!inPanel()">
        @if (ev(); as e) {
          <div class="status">
            <span class="wi-chip" [class]="'wi-chip ev-' + e.type"><lawms-icon [name]="e.type === 'legal_date' ? 'flag' : 'calendar'" [size]="13" />{{ 'calendar.type.' + e.type | t }}</span>
            @if (e.status === 'cancelled') { <span class="wi-chip cancelled" data-testid="event-cancelled">{{ 'calendar.event.cancelled' | t }}</span> }
            @if (e.verification === 'verified') { <span class="wi-chip ok" data-testid="event-verified"><lawms-icon name="check" [size]="13" />{{ 'calendar.verification.verified' | t }}</span> }
            @if (e.verification === 'not_verified') { <span class="wi-chip warn" data-testid="event-unverified"><lawms-icon name="alert" [size]="13" />{{ 'calendar.verification.not_verified' | t }}</span> }
          </div>
          @if (e.cancelReason) { <div class="lawms-alert warn" role="status">{{ 'calendar.event.cancelReason' | t: { reason: e.cancelReason } }}</div> }
          @if (e.verificationNote) { <p class="note"><b>{{ 'calendar.event.verifierNote' | t }}</b> {{ e.verificationNote }}</p> }
          @if (e.allowedActions.includes('verify')) {
            <div class="lawms-alert info verify" role="status" data-testid="event-verify-bar">
              <lawms-icon name="flag" [size]="16" /><span class="grow">{{ 'calendar.verify.ask' | t }}</span>
              <button mat-flat-button class="lawms-cta" type="button" (click)="verify()" data-testid="event-verify">{{ 'calendar.verify.open' | t }}</button>
            </div>
          }
        }

        @if (editable()) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'calendar.fields.title' | t }}</mat-label>
            <input matInput required maxlength="200" [ngModel]="title()" (ngModelChange)="title.set($event)" data-testid="event-title" />
            @if (errors()['title']) { <mat-error>{{ errors()['title'] }}</mat-error> }
          </mat-form-field>
          <div class="two">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'calendar.fields.type' | t }}</mat-label>
              <mat-select [ngModel]="type()" (ngModelChange)="setType($event)" [disabled]="!!ev()" data-testid="event-type">
                @for (t of TYPES; track t) { <mat-option [value]="t">{{ 'calendar.type.' + t | t }}</mat-option> }
              </mat-select>
            </mat-form-field>
            @if (item(); as w) {
              <div class="picked"><span class="lbl">{{ 'tasks.fields.workItem' | t }}</span>
                <span class="lawms-chip"><lawms-icon name="briefcase" [size]="13" /><b class="ltr">{{ w.reference }}</b> {{ w.title }}
                  @if (!ev()) { <button type="button" (click)="item.set(null); loadVerifiers()" [attr.aria-label]="'common.delete' | t"><lawms-icon name="x" [size]="12" /></button> }</span></div>
            } @else if (!ev()) {
              <mat-form-field appearance="outline">
                <mat-label>{{ 'tasks.fields.workItem' | t }} ({{ 'common.optional' | t }})</mat-label>
                <input matInput [ngModel]="itemQuery()" (ngModelChange)="onItemInput($event)" [matAutocomplete]="ac" autocomplete="off" data-testid="event-item" />
                <mat-autocomplete #ac="matAutocomplete" (optionSelected)="pickItem($event.option.value)">
                  @for (i of itemOptions(); track i.id) { <mat-option [value]="i"><b>{{ i.reference }}</b> · {{ i.title }}</mat-option> }
                </mat-autocomplete>
              </mat-form-field>
            }
          </div>
          <div class="three">
            <label class="date"><span>{{ 'calendar.fields.date' | t }}</span>
              <input type="date" required [value]="date()" (change)="date.set($any($event.target).value)" data-testid="event-date" /></label>
            <mat-slide-toggle class="allday" [checked]="allDay()" (change)="allDay.set($event.checked)" data-testid="event-allday">{{ 'calendar.fields.allDay' | t }}</mat-slide-toggle>
            <span></span>
          </div>
          @if (!allDay()) {
            <div class="two">
              <label class="date"><span>{{ 'calendar.fields.start' | t }}</span><input type="time" [value]="start()" (change)="start.set($any($event.target).value)" data-testid="event-start" /></label>
              <label class="date"><span>{{ 'calendar.fields.end' | t }} ({{ 'common.optional' | t }})</span><input type="time" [value]="end()" [min]="start()" (change)="end.set($any($event.target).value)" data-testid="event-end" /></label>
            </div>
          }
          @if (type() === 'legal_date') {
            <div class="lawms-alert error soft" role="note"><lawms-icon name="flag" [size]="16" /><span>{{ 'calendar.event.legalHint' | t }}</span></div>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'calendar.fields.verifier' | t }}</mat-label>
              <mat-select [ngModel]="verifierId()" (ngModelChange)="verifierId.set($event)" required data-testid="event-verifier">
                @for (p of verifiers(); track p.user.id) {
                  <mat-option [value]="p.user.id">{{ language.pick(p.user.fullNameAr, p.user.fullNameEn) }}@if (!p.isAvailable) { · {{ 'availability.away' | t }} }</mat-option>
                }
              </mat-select>
              <mat-hint>{{ 'calendar.event.verifierHint' | t }}</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'calendar.fields.source' | t }}</mat-label>
              <textarea matInput rows="2" maxlength="1000" required [ngModel]="sourceNote()" (ngModelChange)="sourceNote.set($event)" [placeholder]="'calendar.event.sourceHint' | t" data-testid="event-source"></textarea>
            </mat-form-field>
          }
          <lawms-wi-person-picker label="calendar.fields.invitees" permission="tasks.read" [(selected)]="invitees" [max]="50" testId="event-invitees" />
          <mat-form-field appearance="outline">
            <mat-label>{{ 'calendar.fields.location' | t }} ({{ 'common.optional' | t }})</mat-label>
            <input matInput maxlength="1000" [ngModel]="location()" (ngModelChange)="location.set($event)" data-testid="event-location" />
          </mat-form-field>
          <div class="two">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'calendar.fields.repeat' | t }}</mat-label>
              <mat-select [ngModel]="repeat()" (ngModelChange)="repeat.set($event)" data-testid="event-repeat">
                <mat-option value="none">{{ 'calendar.repeat.none' | t }}</mat-option>
                <mat-option value="weekly">{{ 'tasks.recurrence.weekly' | t }}</mat-option>
                <mat-option value="monthly">{{ 'tasks.recurrence.monthly' | t }}</mat-option>
              </mat-select>
            </mat-form-field>
            @if (repeat() !== 'none') {
              <label class="date"><span>{{ 'tasks.fields.endsOn' | t }} ({{ 'common.optional' | t }})</span>
                <input type="date" [value]="repeatUntil()" [min]="date()" (change)="repeatUntil.set($any($event.target).value)" /></label>
            }
          </div>
          @if (confirmAdd()) { <div class="lawms-alert warn" role="alert" data-testid="event-confirm-add"><lawms-icon name="alert" [size]="16" /><span>{{ 'tasks.t4.confirm' | t }}</span></div> }
        } @else if (ev(); as e) {
          <h2 class="ttl" data-testid="event-view-title">{{ e.title }}</h2>
          <dl class="facts">
            <dt>{{ 'calendar.fields.date' | t }}</dt><dd>{{ dateText(e) }}</dd>
            @if (e.workItem) { <dt>{{ 'tasks.fields.workItem' | t }}</dt><dd><a [routerLink]="['/work-items', e.workItem.reference]" class="ltr">{{ e.workItem.reference }}</a> {{ e.workItem.title }}</dd> }
            @if (e.locationNote) { <dt>{{ 'calendar.fields.location' | t }}</dt><dd>{{ e.locationNote }}</dd> }
            @if (e.sourceNote) { <dt>{{ 'calendar.fields.source' | t }}</dt><dd>{{ e.sourceNote }}</dd> }
            @if (e.verifier) { <dt>{{ 'calendar.fields.verifier' | t }}</dt><dd><lawms-wi-person [user]="e.verifier" [size]="24" /></dd> }
            @if (e.invitees.length) { <dt>{{ 'calendar.fields.invitees' | t }}</dt><dd class="people">@for (p of e.invitees; track p.id) { <lawms-wi-person [user]="p" [size]="24" /> }</dd> }
            @if (e.frequency) { <dt>{{ 'calendar.fields.repeat' | t }}</dt><dd>{{ 'tasks.recurrence.' + e.frequency | t }}@if (e.repeatUntil) { · {{ 'calendar.event.until' | t: { date: short(e.repeatUntil) } }} }</dd> }
            <dt>{{ 'calendar.event.createdBy' | t }}</dt><dd><lawms-wi-person [user]="e.createdBy" [size]="24" [sub]="when(e.createdAt)" /></dd>
          </dl>
        }
        @if (error()) { <div class="lawms-alert error" role="alert" data-testid="event-save-error">{{ error() }}</div> }
      </div>
      <div class="foot">
        @if (ev()?.allowedActions?.includes('cancel')) {
          <button mat-button type="button" class="danger" (click)="cancelEvent()" data-testid="event-cancel">{{ 'calendar.event.cancel' | t }}</button>
        }
        <span class="grow"></span>
        <button mat-button type="button" (click)="close()">{{ (editable() ? 'common.cancel' : 'common.close') | t }}</button>
        @if (editable()) {
          <button mat-flat-button class="lawms-cta" type="button" [disabled]="!valid() || busy()" (click)="save()" data-testid="event-save">
            <lawms-icon name="check" [size]="16" class="gap" />{{ (type() === 'legal_date' && (!ev() || ev()?.verification !== 'not_verified') ? 'calendar.event.saveVerify' : 'common.save') | t }}</button>
        }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    :host(:not(.in-panel)) { max-width: 760px; }
    :host(.in-panel) { min-height: 100%; }
    h1 { margin: 0; font-size: 26px; color: var(--lawms-navy); }
    .back { display: inline-flex; gap: 6px; align-items: center; font-size: 14px; }
    .flip { transform: scaleX(-1); } :host-context([dir='ltr']) .flip { transform: none; }
    .body { display: flex; flex-direction: column; gap: 12px; } .body.lawms-card { padding: 20px; }
    mat-form-field { width: 100%; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: start; }
    .three { display: grid; grid-template-columns: 1fr auto 1fr; gap: 14px; align-items: end; }
    .allday { padding-bottom: 12px; }
    .date { display: flex; flex-direction: column; gap: 4px; font-size: 13.5px; color: var(--lawms-muted); }
    .date input { height: 56px; border: 1px solid #c9d3e3; border-radius: 12px; padding: 0 12px; font: inherit; color: var(--lawms-ink); }
    .picked { display: flex; flex-direction: column; gap: 6px; } .lbl { font-size: 13.5px; color: var(--lawms-muted); }
    .picked .lawms-chip { display: inline-flex; gap: 6px; align-items: center; width: fit-content; max-width: 100%; }
    .picked button { border: 0; background: transparent; cursor: pointer; display: inline-flex; padding: 2px; color: inherit; }
    .status { display: flex; gap: 6px; flex-wrap: wrap; }
    .ev-legal_date { background: #fde7e7; color: var(--lawms-red-text); } .ev-meeting { background: #e3f4ea; color: #146c3a; } .ev-follow_up { background: #e6eefa; color: var(--lawms-navy); }
    .cancelled { background: #eceff4; color: var(--lawms-muted); text-decoration: line-through; }
    .ok { background: #e3f4ea; color: #146c3a; } .warn { background: #feebdb; color: var(--lawms-orange-text); }
    .verify { display: flex; align-items: center; gap: 10px; }
    .soft { display: flex; gap: 8px; align-items: center; }
    .grow { flex: 1; }
    .ttl { margin: 0; font-size: 20px; color: var(--lawms-ink); }
    .note { margin: 0; font-size: 14px; }
    .facts { display: grid; grid-template-columns: max-content 1fr; gap: 10px 16px; margin: 0; font-size: 14.5px; }
    .facts dt { color: var(--lawms-muted); } .facts dd { margin: 0; }
    .people { display: flex; flex-direction: column; gap: 6px; }
    .muted { color: var(--lawms-muted); }
    .foot { position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px; padding: 12px 0; background: #fff; border-top: 1px solid var(--lawms-line); margin-top: auto; z-index: 1; }
    :host(:not(.in-panel)) .foot { background: transparent; border: 0; }
    .danger { color: var(--lawms-red-text); }
    .gap { margin-inline-end: 6px; }
    @media (max-width: 560px) { .two, .three { grid-template-columns: 1fr; } }
  `,
})
export class EventFormComponent {
  /** The event to show or edit; none = a new event. */
  readonly id = input<string | null>(null);
  /** A new event's day (the day clicked in the calendar). */
  readonly day = input<string | null>(null);
  readonly workItem = input<WorkItemPick | null>(null);
  readonly inPanel = input(false);

  private readonly api = inject(TasksApi);
  private readonly workItems = inject(WorkItemsApi);
  private readonly store = inject(TasksStore);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly TYPES = TYPES;

  protected readonly ev = signal<CalendarEventDetail | null>(null);
  protected readonly loadError = signal('');
  protected readonly title = signal('');
  protected readonly type = signal<EventType>('meeting');
  protected readonly item = signal<WorkItemPick | null>(null);
  protected readonly itemQuery = signal('');
  protected readonly itemOptions = signal<WorkItemListItem[]>([]);
  protected readonly date = signal('');
  protected readonly allDay = signal(true);
  protected readonly start = signal('09:00');
  protected readonly end = signal('');
  protected readonly invitees = signal<PersonOption[]>([]);
  protected readonly location = signal('');
  protected readonly sourceNote = signal('');
  protected readonly verifierId = signal<string | null>(null);
  protected readonly verifiers = signal<PersonOption[]>([]);
  protected readonly repeat = signal<'none' | 'weekly' | 'monthly'>('none');
  protected readonly repeatUntil = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly confirmAdd = signal(false);
  private itemTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly editable = computed(() => { const e = this.ev(); return !e || e.allowedActions.includes('edit'); });
  protected readonly valid = computed(() => {
    if (this.title().trim().length < 2 || !this.date()) return false;
    if (!this.allDay() && !this.start()) return false;
    if (this.type() === 'legal_date' && (!this.verifierId() || this.sourceNote().trim().length < 3)) return false;
    return true;
  });

  constructor() {
    queueMicrotask(() => {
      const id = this.id();
      if (id) { void this.load(id); return; }
      void this.store.ensureMeta().then((m) => { if (!this.date()) this.date.set(this.day() ?? m.today); }).catch(() => undefined);
      const day = this.day() ?? (this.inPanel() ? null : this.route.snapshot.queryParamMap.get('date'));
      if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) this.date.set(day);
      if (this.workItem()) this.item.set(this.workItem());
    });
  }

  private async load(id: string): Promise<void> {
    try {
      const e = await firstValueFrom(this.api.event(id));
      this.ev.set(e);
      this.title.set(e.title); this.type.set(e.type); this.date.set(e.date);
      this.allDay.set(!e.start); this.start.set(hhmm(e.start) || '09:00'); this.end.set(hhmm(e.end));
      this.item.set(e.workItem ? { id: e.workItem.id, reference: e.workItem.reference, title: e.workItem.title ?? '' } : null);
      this.invitees.set(e.invitees.map((u) => ({ user: u, jobTitle: null, isAvailable: true }) as unknown as PersonOption));
      this.location.set(e.locationNote ?? ''); this.sourceNote.set(e.sourceNote ?? ''); this.verifierId.set(e.verifier?.id ?? null);
      this.repeat.set((e.frequency as 'weekly' | 'monthly' | null) ?? 'none'); this.repeatUntil.set(e.repeatUntil ?? '');
      if (e.type === 'legal_date' && e.allowedActions.includes('edit')) await this.loadVerifiers(e.verifier ? [e.verifier] : []);
    } catch (err) {
      this.loadError.set(errorMessage(this.language, err));
    }
  }

  protected setType(t: EventType): void {
    this.type.set(t);
    if (t === 'legal_date' && !this.verifiers().length) void this.loadVerifiers();
  }

  async loadVerifiers(keep: PersonOption['user'][] = []): Promise<void> {
    const list = await firstValueFrom(this.api.verifiers(this.item()?.id ?? null)).catch(() => [] as PersonOption[]);
    const extra = keep.filter((u) => !list.some((p) => p.user.id === u.id)).map((u) => ({ user: u, jobTitle: null, isAvailable: true }) as unknown as PersonOption);
    this.verifiers.set([...extra, ...list]);
  }

  protected onItemInput(value: string | WorkItemListItem): void {
    if (typeof value !== 'string') return;
    this.itemQuery.set(value);
    if (this.itemTimer) clearTimeout(this.itemTimer);
    this.itemTimer = setTimeout(async () => {
      const q = value.trim();
      if (q.length < 2) { this.itemOptions.set([]); return; }
      const r = await firstValueFrom(this.workItems.list({ tab: 'active', q, page: 1, pageSize: 10 })).catch(() => null);
      this.itemOptions.set(r?.items ?? []);
    }, 250);
  }
  protected pickItem(i: WorkItemListItem): void {
    this.item.set({ id: i.id, reference: i.reference, title: i.title }); this.itemQuery.set(''); this.itemOptions.set([]);
    if (this.type() === 'legal_date') void this.loadVerifiers();
  }

  protected dateText(e: CalendarEventDetail): string {
    const d = formatShortDate(e.date, this.language.lang(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!e.start) return `${d} · ${this.language.t('calendar.fields.allDay')}`;
    return `${d} · ${hhmm(e.start)}${e.end ? `–${hhmm(e.end)}` : ''}`;
  }
  protected short(iso: string): string { return formatShortDate(iso, this.language.lang(), { day: 'numeric', month: 'long', year: 'numeric' }); }
  protected when(iso: string): string { return formatDateTime(iso, this.language.lang()); }

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true); this.error.set(''); this.errors.set({});
    const legal = this.type() === 'legal_date';
    const body: EventRequest = {
      title: this.title().trim(), date: this.date(), start: this.allDay() ? null : time(this.start()), end: this.allDay() || !this.end() ? null : time(this.end()),
      inviteeIds: this.invitees().map((p) => p.user.id), locationNote: this.location().trim() || null,
      sourceNote: legal ? this.sourceNote().trim() : null, verifierId: legal ? this.verifierId() : null,
      recurrence: this.repeat() === 'none' ? null : { frequency: this.repeat() as 'weekly' | 'monthly', dayValue: this.repeatDay(), endsOn: this.repeatUntil() || null },
      confirmAddToWorkItem: this.confirmAdd(),
    };
    try {
      const e = this.ev();
      if (e) {
        const r = await firstValueFrom(this.api.updateEvent(e.id, { ...body, version: e.version }));
        this.snack.open(this.language.t(r.verificationReset ? 'calendar.event.savedReset' : 'calendar.event.saved'), undefined, { duration: 5000 });
      } else {
        await firstValueFrom(this.api.createEvent({ ...body, type: this.type(), workItemId: this.item()?.id ?? null }));
        this.snack.open(this.language.t(legal ? 'calendar.event.createdVerify' : 'calendar.event.created'), undefined, { duration: 5000 });
      }
      this.store.notifyChanged(null);
      this.finish();
    } catch (err) {
      const t4 = notOnItem(err);
      if (t4?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else { this.error.set(errorMessage(this.language, err)); this.errors.set(fieldErrors(err)); }
    } finally {
      this.busy.set(false);
    }
  }

  private repeatDay(): number {
    const d = this.date();
    return this.repeat() === 'weekly' ? new Date(`${d}T00:00:00Z`).getUTCDay() : Number(d.slice(8));
  }

  protected cancelEvent(): void {
    const e = this.ev();
    if (!e) return;
    const data: ReasonDialogData = {
      title: 'calendar.event.cancelTitle', confirm: 'calendar.event.cancel', body: 'calendar.event.cancelBody', required: false, danger: true,
      run: (r) => firstValueFrom(this.api.cancelEvent(e.id, r, e.version)),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.store.notifyChanged(null);
      this.finish();
    });
  }

  protected verify(): void {
    const e = this.ev();
    if (!e) return;
    this.dialog.open(EventVerifyDialogComponent, { data: e, width: '560px', maxWidth: '96vw' }).afterClosed().subscribe((r) => {
      if (!r) return;
      this.snack.open(this.language.t(r === 'verify' ? 'calendar.verify.done' : 'calendar.verify.rejected'), undefined, { duration: 5000 });
      this.store.notifyChanged(null);
      void this.load(e.id);
    });
  }

  private finish(): void {
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate(['/calendar'], { queryParams: { date: this.date() } });
  }
  protected close(): void {
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate(['/calendar']);
  }
}

/** Design 10 A2: the verifier compares the date with its source and confirms or rejects (a note is required to reject). */
@Component({
  selector: 'lawms-event-verify-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent],
  template: `
    <h2 mat-dialog-title>{{ 'calendar.verify.title' | t }}</h2>
    <mat-dialog-content>
      <div class="head"><lawms-icon name="flag" [size]="22" class="ic" />
        <div><b>{{ e.title }}</b><small>{{ when }}@if (e.workItem) { · <span class="ltr">{{ e.workItem.reference }}</span> }
          · {{ 'calendar.verify.enteredBy' | t: { name: language.pick(e.createdBy.fullNameAr, e.createdBy.fullNameEn) } }}</small></div></div>
      <p>{{ 'calendar.verify.body' | t }}</p>
      <span class="lbl">{{ 'calendar.fields.source' | t }}</span>
      <div class="src" data-testid="verify-source">{{ e.sourceNote }}</div>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'calendar.verify.note' | t }} ({{ 'calendar.verify.noteRule' | t }})</mat-label>
        <textarea matInput rows="2" maxlength="1000" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="verify-note"></textarea>
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" class="reject" [disabled]="busy() || note().trim().length < 3" (click)="decide('reject')" data-testid="verify-reject">
        <lawms-icon name="x" [size]="15" class="gap" />{{ 'calendar.verify.reject' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy()" (click)="decide('verify')" data-testid="verify-confirm">
        <lawms-icon name="check" [size]="15" class="gap" />{{ 'calendar.verify.confirm' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .head { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 10px; } .ic { color: var(--lawms-red-text); }
    .head div { display: flex; flex-direction: column; } .head small { color: var(--lawms-muted); font-size: 12.5px; }
    .lbl { display: block; font-size: 13px; color: var(--lawms-muted); margin-bottom: 4px; }
    .src { border: 1px solid #c9d3e3; border-radius: 12px; padding: 10px 12px; margin-bottom: 14px; white-space: pre-wrap; }
    mat-form-field { width: 100%; } .reject { color: var(--lawms-red-text); } .gap { margin-inline-end: 6px; }
  `,
})
export class EventVerifyDialogComponent {
  protected readonly e = inject<CalendarEventDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<EventVerifyDialogComponent, 'verify' | 'reject'>);
  private readonly api = inject(TasksApi);
  protected readonly language = inject(LanguageService);
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly when = formatShortDate(this.e.date, this.language.lang(), { weekday: 'long', day: 'numeric', month: 'long' });

  protected async decide(d: 'verify' | 'reject'): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.verifyEvent(this.e.id, d, this.note().trim() || null, this.e.version));
      this.ref.close(d);
    } catch (err) {
      this.error.set(errorMessage(this.language, err));
    } finally {
      this.busy.set(false);
    }
  }
}
