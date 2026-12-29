import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LookupsStore } from '../../../core/lookups/lookups.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { CATEGORY_LIST } from '../../work-items/data/work-items.store';
import { CHIPS } from '../../work-items/shared/chips';
import { CreateTaskComponent } from '../create/create-task.component';
import { DUE_WITHIN_MAX, DueGroup, dueGroup, dueWithinDays, taskFilterCount, taskParamsFromQuery, taskQueryFromParams } from '../data/task-query';
import { PRIORITIES, PagedResult, PersonOption, STATUSES, SCOPES, TaskCounts, TaskListItem, TaskQuery, TaskScope, TaskSort } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { TaskDetailComponent } from '../detail/task-detail.component';
import { TASK_CHIPS } from '../shared/task-chips';
import { TaskViewsComponent } from '../shared/task-views.component';

const COUNT_KEY: Record<TaskScope, keyof TaskCounts> = {
  mine: 'mine', created: 'created', review: 'review', my_items: 'myItems', participating: 'participating', overdue: 'overdue',
  unassigned: 'unassigned', scheduled: 'scheduled', all: 'all',
};
const GROUPS: readonly DueGroup[] = ['overdue', 'today', 'week', 'later', 'none', 'done'];

/**
 * Tasks list (design row 1 A: scope tabs with counts, filters, table). Phones show cards grouped by due date with
 * the List / Board / Calendar switch on top and a "new task" button (row 12 A). A task opens in the side panel
 * (row 4 A; on tablets and foldables the floating card, row 13 A).
 */
@Component({
  selector: 'lawms-tasks-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatButtonModule, MatFormFieldModule, MatMenuModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent,
    TaskViewsComponent, PersonPickerComponent, ...CHIPS, ...TASK_CHIPS,
  ],
  templateUrl: './tasks-list.component.html',
  styleUrl: './tasks-list.component.scss',
})
export class TasksListComponent {
  private readonly api = inject(TasksApi);
  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly lookups = inject(LookupsStore);
  protected readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly STATUSES = STATUSES;
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly DUE_WITHIN_MAX = DUE_WITHIN_MAX;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} });
  protected readonly query = computed(() => taskQueryFromParams(this.params()));
  protected readonly filters = computed(() => taskFilterCount(this.query()));
  protected readonly result = signal<PagedResult<TaskListItem> | null>(null);
  protected readonly counts = signal<TaskCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly categories = computed(() => this.lookups.items(CATEGORY_LIST));
  private readonly picked = signal<PersonOption | null>(null);
  /** The person in the assignee filter. A link only has the id: the name then comes from the tasks found. */
  protected readonly assignee = computed<PersonOption[]>(() => {
    const id = this.query().assigneeId;
    const picked = this.picked();
    if (!id) return [];
    if (picked?.user.id === id) return [picked];
    const user = this.result()?.items.find((t) => t.assignee?.id === id)?.assignee;
    return user ? [{ user, jobTitleEn: null, jobTitleAr: null, isAvailable: true }] : [];
  });
  protected readonly canCreate = computed(() => this.store.meta()?.canCreate ?? false);
  /** Scopes the caller can use: the counts answer null for the ones needing tasks.read_all. */
  protected readonly scopes = computed(() => SCOPES.filter((s) => { const c = this.counts(); return !c || c[COUNT_KEY[s]] !== null; }));
  protected readonly groups = computed(() => {
    const today = this.store.meta()?.today ?? new Date().toISOString().slice(0, 10);
    const items = this.result()?.items ?? [];
    return GROUPS.map((g) => ({ key: g, items: items.filter((t) => dueGroup(t, today) === g) })).filter((g) => g.items.length);
  });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.store.ensureMeta().catch(() => undefined);
    void this.lookups.ensure().catch(() => undefined);
    effect(() => {
      const q = this.query();
      untracked(() => { this.searchText.set(q.q ?? ''); void this.load(q); });
    });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    if (this.route.snapshot.queryParamMap.get('new') === '1') queueMicrotask(() => this.create());
  }

  protected count(s: TaskScope): number | null { const c = this.counts(); return c ? c[COUNT_KEY[s]] : null; }
  protected setScope(scope: TaskScope): void { this.navigate({ ...this.query(), scope, page: 1 }); }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }
  protected setFilter<K extends keyof TaskQuery>(key: K, value: TaskQuery[K]): void { this.navigate({ ...this.query(), [key]: value, page: 1 }); }
  protected setAssignee(people: PersonOption[]): void { this.picked.set(people[0] ?? null); this.setFilter('assigneeId', people[0]?.user.id); }
  protected setDueWithin(days: string): void { this.setFilter('dueWithin', dueWithinDays(days)); }
  protected setSort(sort: TaskSort): void { this.navigate({ ...this.query(), sort, page: 1 }); }
  protected clearFilters(): void { const q = this.query(); this.navigate({ scope: q.scope, q: q.q, page: 1, pageSize: q.pageSize, sort: q.sort }); }
  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }
  protected typeName(t: TaskListItem): string { return this.language.pick(t.type.nameAr, t.type.nameEn); }

  protected openFromLink(e: MouseEvent, t: TaskListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(t.reference);
  }

  protected open(reference: string): void {
    this.panel.open({ component: TaskDetailComponent, inputs: { reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', reference] });
  }

  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }

  /** Desktop and tablets: the form in the side panel (row 6 A); phones: its own page. */
  protected create(): void {
    if (!this.canCreate() && this.store.meta()) return;
    if (this.viewport.phone()) { void this.router.navigate(['/tasks/new']); return; }
    this.panel.open({ component: CreateTaskComponent, inputs: { inPanel: true }, title: 'tasks.create.title', fullPageUrl: ['/tasks/new'] });
  }

  private navigate(q: TaskQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: taskParamsFromQuery(q) });
  }

  private async load(q: TaskQuery): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    firstValueFrom(this.api.counts(q)).then((c) => id === this.requestId && this.counts.set(c)).catch(() => undefined);
    try {
      const r = await firstValueFrom(this.api.list(q));
      if (id === this.requestId) this.result.set(r);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
