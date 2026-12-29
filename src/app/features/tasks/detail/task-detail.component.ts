import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Type, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate, formatDateTime, formatRelative } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { UserReference } from '../../admin/admin.models';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { AttachmentsComponent } from '../../work-items/detail/sections/attachments.component';
import { CommentsComponent } from '../../work-items/detail/sections/comments.component';
import { UpdatesComponent } from '../../work-items/detail/sections/updates.component';
import { CHIPS, personName } from '../../work-items/shared/chips';
import { CreateTaskComponent } from '../create/create-task.component';
import { ChecklistItem, TaskAction, TaskDetail } from '../data/task.models';
import { TaskStatusRoute, TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import {
  PersonDialogMode, TaskDeadlineDialogComponent, TaskDeleteDialogComponent, TaskEditDialogComponent, TaskEffortDialogComponent,
  TaskPersonDialogComponent, TaskSeriesDialogComponent,
} from '../dialogs/task-dialogs';
import { MarkdownViewComponent } from '../shared/markdown-editor.component';
import { TASK_CHIPS } from '../shared/task-chips';
import { TaskActivityComponent } from './task-activity.component';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { RecordLettersComponent } from '../../correspondence/record/record-letters.component';
import { RecordDocumentsComponent } from '../../documents/record/record-documents.component';
import { DelegationBannerComponent, RouteButtonComponent } from '../../inbox/record/record-routing.component';
import { RoutingHistoryComponent } from '../../inbox/record/routing-history.component';
import { KpiApi } from '../../kpis/data/kpi.api';
import { KpiDefinitions } from '../../kpis/data/kpi.models';
import { DelayExcuseComponent } from '../../kpis/task/delay-excuse.component';
import { TaskEvaluationComponent } from '../../kpis/task/task-evaluation.component';
import { TaskTimeComponent } from '../../kpis/task/task-time.component';

export type TaskTab = 'details' | 'checklist' | 'subtasks' | 'updates' | 'discussion' | 'files' | 'documents' | 'correspondence' | 'routings' | 'time' | 'evaluation' | 'activity';
const ALL_TABS: readonly TaskTab[] = ['details', 'checklist', 'subtasks', 'updates', 'discussion', 'files', 'documents', 'correspondence', 'routings', 'time', 'evaluation', 'activity'];

/** The one big button, in this order of preference; the rest sit next to it or in "More". */
const PRIMARY: readonly TaskAction[] = ['release', 'start', 'complete', 'submit_review', 'resume', 'reopen'];
const SECONDARY: readonly TaskAction[] = ['withdraw_review', 'hold', 'edit'];
const MORE: readonly TaskAction[] = [
  'reassign', 'change_deadline', 'change_reviewer', 'participants', 'effort', 'add_subtask', 'series', 'stop_series', 'archive', 'unarchive', 'cancel', 'delete',
];
const ICON: Partial<Record<TaskAction, IconName>> = {
  release: 'play', start: 'play', complete: 'check', submit_review: 'send', resume: 'play', reopen: 'undo', withdraw_review: 'undo', hold: 'pause',
  edit: 'edit', reassign: 'user', change_deadline: 'calendar', change_reviewer: 'eye', participants: 'users', effort: 'clock', add_subtask: 'plus',
  series: 'refresh', stop_series: 'ban', archive: 'archive', unarchive: 'undo', cancel: 'ban', delete: 'trash',
};
const STATUS_ROUTE: Partial<Record<TaskAction, TaskStatusRoute>> = {
  start: 'start', complete: 'complete', withdraw_review: 'withdraw-review', resume: 'resume', release: 'release',
};

/**
 * One task: in the side panel as one scroll of sections (design row 4 A) and as a full page with tabs (row 5 B).
 * A reviewer sees the review bar inside the task (row 7 B). Buttons come from the server's `allowedActions`.
 */
@Component({
  selector: 'lawms-task-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, FormsModule, CdkDropList, CdkDrag, CdkDragHandle, MatButtonModule, MatMenuModule, RouterLink, TranslatePipe, IconComponent,
    ...CHIPS, ...TASK_CHIPS, MarkdownViewComponent, UpdatesComponent, CommentsComponent, AttachmentsComponent, TaskActivityComponent,
    RouteButtonComponent, DelegationBannerComponent, RoutingHistoryComponent, RecordLettersComponent, RecordDocumentsComponent, DelayExcuseComponent, TaskTimeComponent, TaskEvaluationComponent,
  ],
  templateUrl: './task-detail.component.html',
  styleUrl: './task-detail.component.scss',
})
export class TaskDetailComponent {
  readonly reference = input.required<string>();
  readonly inPanel = input(false);

  protected readonly api = inject(TasksApi);
  protected readonly store = inject(TasksStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  protected readonly language = inject(LanguageService);

  protected readonly task = signal<TaskDetail | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly tab = signal<TaskTab>('details');
  private readonly auth = inject(AuthStore);
  protected readonly canRoute = this.auth.has(P.inbox.read);
  protected readonly canReadLetters = this.auth.has(P.correspondence.read);
  /** Feature 10: a letter can be registered from an open task; the server checks its work item. */
  protected readonly canAddLetter = computed(() => {
    const t = this.task();
    return !!t && !t.archive && !['done', 'cancelled'].includes(t.status) && this.auth.has(P.correspondence.create);
  });
  /** Feature 11: the API offers `add_document` on an open task to people who may add documents. */
  protected readonly canReadDocuments = this.auth.has(P.documents.read);
  protected readonly documentRecord = computed(() => { const t = this.task(); return t?.allowedActions.includes('add_document') ? { kind: 'task' as const, reference: t.reference } : null; });
  protected readonly TABS = ALL_TABS.filter((x) => (x !== 'routings' || this.canRoute) && (x !== 'correspondence' || this.canReadLetters) && (x !== 'documents' || this.canReadDocuments));
  protected readonly reloadKey = signal(0);
  /** Feature 08: delay reasons and evaluation criteria for the KPI sections. */
  protected readonly kpiDefs = signal<KpiDefinitions | null>(null);
  protected readonly newLine = signal('');
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  protected readonly changesNote = signal('');
  protected readonly showChanges = signal(false);

  protected readonly allowed = computed(() => new Set(this.task()?.allowedActions ?? []));
  protected readonly primary = computed(() => PRIMARY.find((a) => this.allowed().has(a)) ?? null);
  protected readonly secondary = computed(() => SECONDARY.filter((a) => this.allowed().has(a)));
  protected readonly more = computed(() => MORE.filter((a) => this.allowed().has(a) && (a !== 'delete' || this.canDeleteNow())));
  protected readonly canReview = computed(() => this.allowed().has('approve') || this.allowed().has('request_changes'));
  protected readonly people = computed<UserReference[]>(() => {
    const t = this.task();
    if (!t) return [];
    return [t.createdBy, ...(t.assignee ? [t.assignee] : []), ...(t.reviewer ? [t.reviewer] : []), ...t.reviewGroup, ...t.participants];
  });
  protected readonly canDeleteNow = computed(() => {
    const a = this.task()?.archive;
    return !!a && new Date(`${a.deleteAvailableFrom}T00:00:00`).getTime() <= Date.now();
  });

  constructor() {
    const destroy = inject(DestroyRef);
    void this.store.ensureMeta().catch(() => undefined);
    firstValueFrom(inject(KpiApi).definitions()).then((d) => this.kpiDefs.set(d)).catch(() => undefined);
    effect(() => {
      const ref = this.reference();
      untracked(() => {
        this.task.set(null);
        void this.load();
        if (this.inPanel()) this.notifications.readFor(`/tasks/${ref}`);
      });
    });
    effect(() => { const t = this.task(); if (!this.inPanel() && t) untracked(() => this.crumb.extra.set(t.reference)); });
    const tab = this.route.snapshot.queryParamMap.get('tab') as TaskTab | null;
    if (tab && this.TABS.includes(tab)) this.tab.set(tab);
    const sub = this.router.events.subscribe((e) => { const t = this.task(); if (e instanceof NavigationEnd && !this.inPanel() && t) this.crumb.extra.set(t.reference); });
    destroy.onDestroy(() => { sub.unsubscribe(); if (!this.inPanel()) this.crumb.extra.set(''); });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  /** Late now, or finished after its due date: the delay-excuse box applies (X11). */
  protected late(t: TaskDetail): boolean {
    if (!t.dueDate) return false;
    if (t.overdue) return true;
    return t.status === 'done' && !!t.completedAt && t.completedAt.slice(0, 10) > t.dueDate;
  }
  protected tabShown(x: TaskTab, t: TaskDetail): boolean { return x !== 'evaluation' || t.status === 'done'; }
  protected date(d: string | null | undefined): string { return d ? formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang()) : ''; }
  protected dateTime(d: string | null | undefined): string { return d ? formatDateTime(d, this.language.lang()) : ''; }
  protected when(d: string | null | undefined): string { return d ? formatRelative(d, this.language.lang()) : ''; }
  protected progress(t: TaskDetail): { done: number; total: number } { return { done: t.checklist.filter((l) => l.done).length, total: t.checklist.length }; }
  protected reviewers(t: TaskDetail): string { return t.reviewGroup.map((u) => this.name(u)).join('، '); }
  protected icon(a: TaskAction): IconName { return ICON[a] ?? 'more'; }
  protected typeName(t: TaskDetail): string { return this.language.pick(t.type.nameAr, t.type.nameEn); }
  protected seriesText(t: TaskDetail): string {
    const s = t.series;
    if (!s) return '';
    const day = s.frequency === 'weekly' ? this.language.t(`tasks.days.${s.dayValue}`) : String(s.dayValue);
    return this.language.t(`tasks.recurrence.${s.frequency}Text`, { day, next: this.date(s.nextDueDate) });
  }

  protected setTab(t: TaskTab): void {
    this.tab.set(t);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'details' ? null : t }, replaceUrl: true });
  }

  async load(): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const t = await firstValueFrom(this.api.get(ref));
      if (ref !== this.reference()) return;
      this.task.set(t);
      this.notFound.set(false);
    } catch (e) {
      this.notFound.set(e instanceof ApiError && (e.status === 404 || e.status === 403));
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected run(action: TaskAction): void {
    const t = this.task();
    if (!t) return;
    const route = STATUS_ROUTE[action];
    if (route) { void this.simple(() => this.api.status(t.id, route, t.version)); return; }
    switch (action) {
      case 'hold': case 'cancel': case 'reopen':
        this.reason(action, true, (r) => this.api.status(t.id, action, t.version, r));
        return;
      case 'archive': this.reason('archive', false, (r) => this.api.archive(t.id, r, t.version)); return;
      case 'unarchive': this.reason('unarchive', false, (r) => this.api.unarchive(t.id, r, t.version)); return;
      case 'stop_series': this.reason('stop_series', false, () => this.api.stopSeries(t.id)); return;
      case 'submit_review': this.person('submit_review'); return;
      case 'reassign': this.person('assign'); return;
      case 'change_reviewer': this.person('reviewer'); return;
      case 'participants': this.person('participants'); return;
      case 'edit': this.open(TaskEditDialogComponent, '720px'); return;
      case 'change_deadline': this.open(TaskDeadlineDialogComponent, '480px'); return;
      case 'effort': this.open(TaskEffortDialogComponent, '480px'); return;
      case 'series': this.open(TaskSeriesDialogComponent, '520px'); return;
      case 'delete': this.delete(t); return;
      case 'add_subtask': this.addSubtask(t); return;
      default: return;
    }
  }

  // ── review (row 7 B) ──
  protected approve(): void {
    const t = this.task();
    if (t) void this.simple(() => this.api.review(t.id, 'approve', null, t.version));
  }
  protected async requestChanges(): Promise<void> {
    const t = this.task();
    if (!t || this.changesNote().trim().length < 3) return;
    await this.simple(() => this.api.review(t.id, 'changes', this.changesNote().trim(), t.version));
    this.changesNote.set('');
    this.showChanges.set(false);
  }

  // ── checklist ──
  protected async tick(line: ChecklistItem): Promise<void> {
    const t = this.task();
    if (!t || !this.allowed().has('checklist_tick')) return;
    await this.simple(() => this.api.updateLine(t.id, line.id, { done: !line.done }));
  }
  protected async addLine(): Promise<void> {
    const t = this.task();
    const text = this.newLine().trim();
    if (!t || !text) return;
    await this.simple(() => this.api.addLine(t.id, text));
    this.newLine.set('');
  }
  protected startEdit(line: ChecklistItem): void { this.editing.set(line.id); this.editText.set(line.text); }
  protected async saveEdit(line: ChecklistItem): Promise<void> {
    const t = this.task();
    const text = this.editText().trim();
    this.editing.set(null);
    if (t && text && text !== line.text) await this.simple(() => this.api.updateLine(t.id, line.id, { text }));
  }
  protected async removeLine(line: ChecklistItem): Promise<void> {
    const t = this.task();
    if (t) await this.simple(() => this.api.removeLine(t.id, line.id));
  }
  protected async reorder(e: CdkDragDrop<ChecklistItem[]>): Promise<void> {
    const t = this.task();
    if (!t || e.previousIndex === e.currentIndex) return;
    const lines = [...t.checklist];
    moveItemInArray(lines, e.previousIndex, e.currentIndex);
    this.task.set({ ...t, checklist: lines });
    await this.simple(() => this.api.reorder(t.id, lines.map((l) => l.id)));
  }

  protected openSubtask(reference: string): void {
    if (this.inPanel()) this.panel.open({ component: TaskDetailComponent, inputs: { reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', reference] });
    else void this.router.navigate(['/tasks', reference]);
  }

  private addSubtask(t: TaskDetail): void {
    this.panel.open({
      component: CreateTaskComponent, inputs: { inPanel: true, parent: t }, title: 'tasks.create.subtaskTitle', fullPageUrl: ['/tasks/new'],
      onClose: () => void this.afterChange(),
    });
  }

  private person(mode: PersonDialogMode): void {
    const t = this.task();
    if (!t) return;
    this.dialog.open(TaskPersonDialogComponent, { data: { task: t, mode }, width: '560px', maxWidth: '96vw' }).afterClosed()
      .subscribe((r) => { if (r) { this.added(r); void this.afterChange(); } });
  }

  private open<T>(component: Type<T>, width: string): void {
    const t = this.task();
    if (!t) return;
    this.dialog.open(component, { data: t, width, maxWidth: '96vw' }).afterClosed().subscribe((r) => { if (r) { this.added(r); void this.afterChange(); } });
  }

  private added(r: unknown): void {
    const people = (r as { addedToWorkItem?: UserReference[] }).addedToWorkItem ?? [];
    if (people.length) this.snack.open(this.language.t('tasks.t4.added', { names: people.map((p) => this.name(p)).join('، ') }), undefined, { duration: 6000 });
  }

  private reason(action: string, required: boolean, call: (r: string | null) => Observable<unknown>): void {
    const data: ReasonDialogData = {
      title: `tasks.dialog.${action}.title`, confirm: `tasks.dialog.${action}.confirm`, body: `tasks.dialog.${action}.body`, required,
      danger: action === 'cancel', run: (r) => firstValueFrom(call(r)),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' }).afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); });
  }

  private delete(t: TaskDetail): void {
    this.dialog.open(TaskDeleteDialogComponent, { data: t, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.snack.open(this.language.t('tasks.dialog.delete.done', { reference: t.reference }), undefined, { duration: 6000 });
      this.store.notifyChanged(null);
      if (this.inPanel()) this.panel.close();
      else void this.router.navigate(['/tasks']);
    });
  }

  private async simple(call: () => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.afterChange();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'Task.Concurrency') this.stale.set(true);
      else this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async afterChange(): Promise<void> {
    this.store.notifyChanged(this.reference());
    this.reloadKey.update((k) => k + 1);
    await this.load();
  }
}
