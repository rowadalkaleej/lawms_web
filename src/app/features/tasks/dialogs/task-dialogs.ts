import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Observable, firstValueFrom, of } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { UserReference } from '../../admin/admin.models';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { COMPLEXITIES, PRIORITIES, PersonOption, TaskComplexity, TaskDetail, TaskPriority, TaskVersionResponse } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { KpiHistoryChoiceComponent } from '../../kpis/shared/kpi-history-choice.component';
import { KpiHistoryChoice } from '../../kpis/data/kpi.models';
import { MarkdownEditorComponent } from '../shared/markdown-editor.component';

const COMMON = [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, TranslatePipe];
const STYLES = `
  mat-form-field, .full { width: 100%; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .col { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
  .date { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--lawms-muted); }
  .date input { height: 44px; border: 1px solid #b8c4dd; border-radius: 12px; padding: 0 12px; font: inherit; color: var(--lawms-ink); }
  .hint { margin: 0; font-size: 13px; color: var(--lawms-muted); line-height: 1.6; }
  .confirm { background: #feebdb; color: var(--lawms-orange-text); border-radius: 12px; padding: 10px 12px; font-size: 13.5px; line-height: 1.6; }
  .danger { --mat-button-filled-container-color: var(--lawms-red-text); }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
`;

/** People not on a restricted item: the API says who and whether the caller may add them (T4). */
export function notOnItem(e: unknown): { canAdd: boolean } | null {
  return e instanceof ApiError && e.code === 'Task.PersonNotOnItem' ? { canAdd: e.extras['canAdd'] === true } : null;
}

/** Shared busy / error / confirm-to-add handling of the task dialogs. */
abstract class TaskDialogBase {
  protected readonly language = inject(LanguageService);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** Set when the people must be added to the restricted work item first; the next save confirms it. */
  protected readonly confirmAdd = signal(false);
  protected abstract readonly ref: MatDialogRef<unknown, TaskVersionResponse | boolean>;

  protected async save(call: (confirm: boolean) => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(call(this.confirmAdd()));
      this.ref.close((r as TaskVersionResponse) ?? true);
    } catch (e) {
      const t4 = notOnItem(e);
      if (t4?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Edit the details (title, Markdown description, type, priority, complexity, start). */
import { candidateLoads } from '../../kpis/data/candidate-loads';
@Component({
  selector: 'lawms-task-edit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, MarkdownEditorComponent],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.edit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.title' | t }}</mat-label>
        <input matInput required maxlength="200" [(ngModel)]="title" data-testid="edit-title" /></mat-form-field>
      <lawms-md-editor [(value)]="description" />
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.type' | t }}</mat-label>
          <mat-select [(ngModel)]="typeId">@for (c of store.meta()?.types ?? []; track c.id) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> }</mat-select></mat-form-field>
        <label class="date"><span>{{ 'tasks.fields.startDate' | t }}</span><input type="date" [(ngModel)]="startDate" /></label>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.priority' | t }}</mat-label>
          <mat-select [(ngModel)]="priority">@for (p of PRIORITIES; track p) { <mat-option [value]="p">{{ 'workItems.priority.' + p | t }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.complexity' | t }}</mat-label>
          <mat-select [(ngModel)]="complexity">@for (c of COMPLEXITIES; track c) { <mat-option [value]="c">{{ 'tasks.complexity.' + c | t }}</mat-option> }</mat-select></mat-form-field>
      </div>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || title.trim().length < 3" (click)="ok()" data-testid="edit-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskEditDialogComponent extends TaskDialogBase {
  protected readonly task = inject<TaskDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskEditDialogComponent, TaskVersionResponse | boolean>);
  protected readonly store = inject(TasksStore);
  private readonly api = inject(TasksApi);
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly COMPLEXITIES = COMPLEXITIES;
  protected title = this.task.title;
  protected description = this.task.description ?? '';
  protected typeId = this.task.type.id;
  protected priority: TaskPriority = this.task.priority;
  protected complexity: TaskComplexity = this.task.complexity;
  protected startDate = this.task.startDate;

  protected ok(): void {
    void this.save(() => this.api.update(this.task.id, {
      title: this.title.trim(), description: this.description.trim() || null, typeId: this.typeId, priority: this.priority,
      complexity: this.complexity, startDate: this.startDate, version: this.task.version,
    }));
  }
}

/** Set, change or remove the due date (creator and supervisors on the item, Q17). */
@Component({
  selector: 'lawms-task-deadline-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.deadline.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <label class="date"><span>{{ 'tasks.fields.dueDate' | t }}</span><input type="date" [min]="task.startDate" [(ngModel)]="due" data-testid="deadline-date" /></label>
      <p class="hint">{{ 'tasks.dialog.deadline.hint' | t }}</p>
      @if (needsReason()) {
        <mat-form-field appearance="outline"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
          <textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason" data-testid="deadline-reason"></textarea></mat-form-field>
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (task.dueDate) { <button mat-button type="button" (click)="remove()" [disabled]="busy() || reason.trim().length < 3" data-testid="deadline-remove">{{ 'tasks.dialog.deadline.remove' | t }}</button> }
      <span class="full"></span>
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !due || (needsReason() && reason.trim().length < 3)" (click)="ok()" data-testid="deadline-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskDeadlineDialogComponent extends TaskDialogBase {
  protected readonly task = inject<TaskDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskDeadlineDialogComponent, TaskVersionResponse | boolean>);
  private readonly api = inject(TasksApi);
  protected due = this.task.dueDate ?? '';
  protected reason = '';
  /** A reason is needed unless this is the first date. */
  protected readonly needsReason = computed(() => !!this.task.dueDate);
  protected ok(): void { void this.save(() => this.api.deadline(this.task.id, this.due, this.reason.trim() || null, this.task.version)); }
  protected remove(): void { void this.save(() => this.api.deadline(this.task.id, null, this.reason.trim(), this.task.version)); }
}

export type PersonDialogMode = 'assign' | 'reviewer' | 'participants' | 'submit_review';
export interface PersonDialogData { task: TaskDetail; mode: PersonDialogMode; }

/** Assign / reviewer / participants / submit for review: people pickers with the restricted-item confirm (T4). */
@Component({
  selector: 'lawms-task-person-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.' + data.mode + '.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      @if (data.mode === 'reviewer') {
        <mat-slide-toggle [(ngModel)]="requiresReview" data-testid="requires-review">{{ 'tasks.fields.requiresReview' | t }}</mat-slide-toggle>
      }
      @if (data.mode === 'submit_review' || (data.mode === 'reviewer' && requiresReview)) {
        <p class="hint">{{ 'tasks.review.groupHint' | t }}</p>
        @if (automatic().length) { <p class="hint"><strong>{{ 'tasks.review.automatic' | t }}:</strong> {{ automatic() }}</p> }
      }
      @if (data.mode !== 'reviewer' || requiresReview) {
        <lawms-wi-person-picker [max]="data.mode === 'participants' ? 20 : 1" [label]="pickLabel()" [selected]="picked()" (selectedChange)="picked.set($event)" [loads]="loads()"
          [source]="source()" permission="tasks.read" testId="task-person" />
      }
      @if (data.mode === 'assign' || data.mode === 'submit_review') {
        <mat-form-field appearance="outline"><mat-label>{{ (data.mode === 'assign' ? 'workItems.fields.reason' : 'tasks.review.note') | t }} ({{ 'common.optional' | t }})</mat-label>
          <textarea matInput rows="2" maxlength="1000" [(ngModel)]="note" data-testid="person-note"></textarea></mat-form-field>
      }
      @if (confirmAdd()) { <div class="confirm" role="alert" data-testid="confirm-add">{{ 'tasks.t4.confirm' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || (data.mode === 'assign' && !picked().length && !data.task.assignee)" (click)="ok()" data-testid="person-save">
        {{ (confirmAdd() ? 'tasks.t4.addAndSave' : data.mode === 'submit_review' ? 'tasks.actions.submit_review' : 'common.save') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskPersonDialogComponent extends TaskDialogBase {
  protected readonly data = inject<PersonDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskPersonDialogComponent, TaskVersionResponse | boolean>);
  private readonly api = inject(TasksApi);
  protected requiresReview = this.data.task.requiresReview;
  protected note = '';
  protected readonly picked = signal<PersonOption[]>(this.initial());
  /** X9: load chips when reassigning (workload.view only). */
  protected readonly loads = this.data.mode === 'assign' ? candidateLoads(signal({ taskId: this.data.task.id })) : signal({}).asReadonly();
  private readonly reviewers = signal<{ automatic: PersonOption[]; candidates: PersonOption[] } | null>(null);
  protected readonly automatic = computed(() => (this.reviewers()?.automatic ?? []).map((p) => this.language.pick(p.user.fullNameAr, p.user.fullNameEn)).join('، '));
  protected readonly pickLabel = computed(() => ({
    assign: 'tasks.fields.assignee', reviewer: 'tasks.fields.reviewer', participants: 'tasks.fields.participants', submit_review: 'tasks.fields.reviewer',
  })[this.data.mode]);
  /** Reviewer pickers offer the API's candidates (people who review); the others search people who can open tasks. */
  protected readonly source = computed(() => {
    if (this.data.mode === 'reviewer' || this.data.mode === 'submit_review') return () => of(this.reviewers()?.candidates ?? []);
    return null;
  });

  constructor() {
    super();
    if (this.data.mode === 'reviewer' || this.data.mode === 'submit_review') {
      firstValueFrom(this.api.reviewers(this.data.task.id)).then((r) => this.reviewers.set(r)).catch(() => this.reviewers.set({ automatic: [], candidates: [] }));
    }
  }

  private initial(): PersonOption[] {
    const t = this.data.task;
    const opt = (u: UserReference): PersonOption => ({ user: u, jobTitleAr: null, jobTitleEn: null, isAvailable: true });
    if (this.data.mode === 'assign') return t.assignee ? [opt(t.assignee)] : [];
    if (this.data.mode === 'reviewer' || this.data.mode === 'submit_review') return t.reviewer ? [opt(t.reviewer)] : [];
    if (this.data.mode === 'participants') return t.participants.map(opt);
    return [];
  }

  protected ok(): void {
    const t = this.data.task;
    const first = this.picked()[0]?.user.id ?? null;
    switch (this.data.mode) {
      case 'assign': void this.save((c) => this.api.assign(t.id, first, this.note.trim() || null, t.version, c)); return;
      case 'reviewer': void this.save((c) => this.api.reviewer(t.id, this.requiresReview, this.requiresReview ? first : null, t.version, c)); return;
      case 'participants': void this.save((c) => this.api.participants(t.id, this.picked().map((p) => p.user.id), t.version, c)); return;
      case 'submit_review': void this.save((c) => this.api.submitReview(t.id, this.note.trim() || null, t.version, first, c)); return;
    }
  }
}

/** Estimated and actual hours (steps of 0.5). */
@Component({
  selector: 'lawms-task-effort-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.effort.title' | t }}</h2>
    <mat-dialog-content><div class="grid">
      <mat-form-field appearance="outline"><mat-label>{{ 'tasks.fields.estimatedHours' | t }}</mat-label><input matInput type="number" min="0" max="999.5" step="0.5" [(ngModel)]="estimated" /></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'tasks.fields.actualHours' | t }}</mat-label><input matInput type="number" min="0" max="999.5" step="0.5" [(ngModel)]="actual" /></mat-form-field>
    </div>@if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy()" (click)="ok()">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskEffortDialogComponent extends TaskDialogBase {
  protected readonly task = inject<TaskDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskEffortDialogComponent, TaskVersionResponse | boolean>);
  private readonly api = inject(TasksApi);
  protected estimated: number | null = this.task.estimatedHours;
  protected actual: number | null = this.task.actualHours;
  protected ok(): void { void this.save(() => this.api.effort(this.task.id, this.estimated ?? null, this.actual ?? null, this.task.version)); }
}

/** Make the task repeat, or change the rule (needs a due date). */
@Component({
  selector: 'lawms-task-series-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.series.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.recurrence.frequency' | t }}</mat-label>
          <mat-select [(ngModel)]="frequency"><mat-option value="weekly">{{ 'tasks.recurrence.weekly' | t }}</mat-option><mat-option value="monthly">{{ 'tasks.recurrence.monthly' | t }}</mat-option></mat-select></mat-form-field>
        @if (frequency === 'weekly') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.recurrence.weekday' | t }}</mat-label>
            <mat-select [(ngModel)]="day">@for (d of [0, 1, 2, 3, 4, 5, 6]; track d) { <mat-option [value]="d">{{ 'tasks.days.' + d | t }}</mat-option> }</mat-select></mat-form-field>
        } @else {
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.recurrence.monthDay' | t }}</mat-label>
            <input matInput type="number" min="1" max="31" [(ngModel)]="day" /></mat-form-field>
        }
      </div>
      <label class="date"><span>{{ 'tasks.recurrence.endsOn' | t }} ({{ 'common.optional' | t }})</span><input type="date" [(ngModel)]="endsOn" /></label>
      <p class="hint">{{ 'tasks.recurrence.hint' | t }}</p>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy()" (click)="ok()">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskSeriesDialogComponent extends TaskDialogBase {
  protected readonly task = inject<TaskDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskSeriesDialogComponent, TaskVersionResponse | boolean>);
  private readonly api = inject(TasksApi);
  protected frequency: 'weekly' | 'monthly' = this.task.series?.frequency ?? 'weekly';
  protected day = this.task.series?.dayValue ?? (this.task.dueDate ? new Date(`${this.task.dueDate}T00:00:00`).getDay() : 0);
  protected endsOn = this.task.series?.endsOn ?? '';
  protected ok(): void {
    void this.save(() => this.api.series(this.task.id, { frequency: this.frequency, dayValue: Number(this.day), endsOn: this.endsOn || null }));
  }
}

/** Delete an archived standalone task for good: reason, its reference and the caller's password. */
@Component({
  selector: 'lawms-task-delete-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, KpiHistoryChoiceComponent],
  template: `
    <h2 mat-dialog-title>{{ 'tasks.dialog.delete.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'tasks.dialog.delete.body' | t }}</p>
      @if (task.archive?.documents; as n) { <p class="hint" data-testid="delete-documents">{{ 'documents.goWith' | t: { n } }}</p> }
      <lawms-kpi-history-choice [taskId]="task.id" [(choice)]="kpiHistory" />
      <mat-form-field appearance="outline"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label><textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason"></textarea></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'tasks.dialog.delete.typeReference' | t: { reference: task.reference } }}</mat-label><input matInput [(ngModel)]="confirm" autocomplete="off" /></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'tasks.dialog.delete.password' | t }}</mat-label><input matInput type="password" [(ngModel)]="password" autocomplete="current-password" /></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="danger" type="button" [disabled]="busy() || reason.trim().length < 3 || confirm !== task.reference || !password" (click)="ok()">{{ 'tasks.actions.delete' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class TaskDeleteDialogComponent extends TaskDialogBase {
  protected readonly task = inject<TaskDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TaskDeleteDialogComponent, TaskVersionResponse | boolean>);
  private readonly api = inject(TasksApi);
  protected reason = '';
  protected confirm = '';
  protected password = '';
  protected readonly kpiHistory = signal<KpiHistoryChoice>('keep');
  protected ok(): void { void this.save(() => this.api.delete(this.task.id, this.reason.trim(), this.confirm, this.password, this.kpiHistory())); }
}
