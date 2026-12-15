import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { CHIPS } from '../../work-items/shared/chips';
import { CreateTaskComponent, WorkItemPick } from '../create/create-task.component';
import { TaskListItem } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { TaskDetailComponent } from '../detail/task-detail.component';
import { TASK_CHIPS } from '../shared/task-chips';

type Filter = 'open' | 'done' | 'all';
const OPEN = new Set(['scheduled', 'todo', 'in_progress', 'in_review', 'on_hold']);

/**
 * The Tasks tab / section of a work item (design row 11 A: a table with Open / Done / All and "task for this item").
 * `compact` (the item's side panel) lists the open tasks only, without the table head.
 */
@Component({
  selector: 'lawms-wi-tasks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, TranslatePipe, IconComponent, ...CHIPS, ...TASK_CHIPS],
  template: `
    @if (!compact()) {
      <div class="head">
        <nav class="tabs" role="tablist">
          @for (f of FILTERS; track f) {
            <button type="button" role="tab" class="tab" [class.on]="filter() === f" [attr.aria-selected]="filter() === f" (click)="filter.set(f)" [attr.data-testid]="'wi-tasks-' + f">
              {{ 'tasks.wi.' + f | t }}<span class="n">{{ count(f) }}</span></button>
          }
        </nav>
        @if (canAdd()) {
          <button mat-flat-button class="lawms-cta" type="button" (click)="create()" data-testid="wi-task-new"><lawms-icon name="plus" [size]="16" class="gap" />{{ 'tasks.wi.new' | t }}</button>
        }
      </div>
    }
    @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    @if (compact()) {
      <ul class="mini">
        @for (t of shown().slice(0, 5); track t.id) {
          <li data-testid="wi-task-row"><a [routerLink]="['/tasks', t.reference]" class="ttl">{{ t.title }}</a>
            <lawms-task-status [status]="t.status" />@if (t.dueDate) { <lawms-wi-due [date]="t.dueDate" [overdue]="t.overdue" /> }</li>
        } @empty { <li class="muted">{{ 'tasks.wi.none' | t }}</li> }
      </ul>
      @if (canAdd()) { <button type="button" class="lnk" (click)="create()" data-testid="wi-task-new">+ {{ 'tasks.wi.new' | t }}</button> }
    } @else {
      <div class="scroll">
        <table>
          <thead><tr>
            <th>{{ 'tasks.fields.reference' | t }}</th><th>{{ 'tasks.fields.task' | t }}</th><th>{{ 'tasks.fields.status' | t }}</th>
            <th>{{ 'tasks.fields.priority' | t }}</th><th>{{ 'tasks.fields.assignee' | t }}</th><th>{{ 'tasks.fields.dueDate' | t }}</th>
          </tr></thead>
          <tbody>
            @for (t of shown(); track t.id) {
              <tr data-testid="wi-task-row" [class.selected]="panel.isOpen('reference', t.reference)">
                <td class="ref ltr">{{ t.reference }}</td>
                <td class="tc"><a [href]="'/tasks/' + t.reference" class="ttl" (click)="open($event, t)">@if (t.isSubtask) { <lawms-icon name="tasks" [size]="13" class="si" /> }{{ t.title }}</a>
                  @if (t.openSubtasks) { <span class="sub muted">{{ 'tasks.openSubtasks' | t: { n: t.openSubtasks } }}</span> }
                  @if (t.checklist.total) { <lawms-task-progress [p]="t.checklist" class="pg" /> }</td>
                <td><lawms-task-status [status]="t.status" /></td>
                <td><lawms-wi-priority [priority]="t.priority" /></td>
                <td>@if (t.assignee) { <lawms-wi-person [user]="t.assignee" [size]="26" /> } @else { <span class="muted">{{ 'tasks.unassigned' | t }}</span> }</td>
                <td>@if (t.dueDate) { <lawms-wi-due [date]="t.dueDate" [overdue]="t.overdue" /> } @else { <span class="muted">—</span> }</td>
              </tr>
            } @empty { <tr><td colspan="6" class="empty">{{ (loading() ? 'common.loading' : 'tasks.wi.none') | t }}</td></tr> }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .sub { display: block; font-size: 12px; }
    .head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: space-between; border-bottom: 1px solid var(--lawms-line); margin-bottom: 4px; }
    .tabs { display: flex; gap: 4px; }
    .tab { all: unset; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; padding: 12px 10px 10px; font-size: 14.5px; color: var(--lawms-muted); border-bottom: 3px solid transparent; }
    .tab.on { color: var(--lawms-navy); font-weight: 700; border-bottom-color: var(--lawms-orange); }
    .tab .n { background: var(--lawms-tint); color: var(--lawms-navy); border-radius: 999px; padding: 0 7px; font-size: 12px; }
    .tab.on .n { background: var(--lawms-navy); color: #fff; }
    .gap { margin-inline-end: 6px; }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14.5px; }
    th { text-align: start; font-weight: 500; font-size: 13px; color: var(--lawms-muted); padding: 10px; border-bottom: 1px solid var(--lawms-line); white-space: nowrap; }
    td { padding: 11px 10px; border-bottom: 1px solid var(--lawms-line); vertical-align: middle; }
    tr.selected td { background: #f6f9fe; }
    .ref { color: var(--lawms-muted); font-size: 13px; white-space: nowrap; }
    .tc { min-width: 220px; }
    .ttl { color: var(--lawms-ink); font-weight: 600; text-decoration: none; } .ttl:hover { color: var(--lawms-navy); text-decoration: underline; }
    .si { display: inline-flex; vertical-align: -2px; margin-inline-end: 4px; color: var(--lawms-muted); }
    .pg { display: flex; max-width: 180px; margin-top: 4px; }
    .muted { color: var(--lawms-muted); } .empty { text-align: center; color: var(--lawms-muted); padding: 24px; }
    .mini { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .mini li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; }
    .mini .ttl { flex: 1; min-width: 0; font-weight: 500; }
    .lnk { border: 0; background: transparent; color: var(--lawms-navy); cursor: pointer; font: inherit; font-size: 13.5px; padding: 6px 0 0; text-decoration: underline; }
  `,
})
export class WorkItemTasksComponent {
  readonly item = input.required<WorkItemPick>();
  readonly canAdd = input(false);
  readonly compact = input(false);
  /** The item page itself is in the side panel: a task opens as its page then. */
  readonly inPanel = input(false);

  private readonly api = inject(TasksApi);
  private readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  protected readonly panel = inject(SidePanel);
  private readonly language = inject(LanguageService);
  protected readonly FILTERS: readonly Filter[] = ['open', 'done', 'all'];
  protected readonly filter = signal<Filter>('open');
  protected readonly tasks = signal<TaskListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly shown = computed(() => this.byFilter(this.compact() ? 'open' : this.filter()));

  constructor() {
    effect(() => { const id = this.item().id; untracked(() => void this.load(id)); });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.item().id));
  }

  protected count(f: Filter): number { return this.byFilter(f).length; }
  private byFilter(f: Filter): TaskListItem[] {
    const all = this.tasks();
    return f === 'all' ? all : f === 'open' ? all.filter((t) => OPEN.has(t.status)) : all.filter((t) => t.status === 'done');
  }

  protected open(e: MouseEvent, t: TaskListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (this.inPanel()) { void this.router.navigate(['/tasks', t.reference]); return; }
    this.panel.open({ component: TaskDetailComponent, inputs: { reference: t.reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', t.reference] });
  }

  protected create(): void {
    this.panel.open({ component: CreateTaskComponent, inputs: { inPanel: true, workItem: this.item() }, title: 'tasks.create.title', fullPageUrl: ['/tasks/new'] });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.tasks.set(await firstValueFrom(this.api.forWorkItem(id)));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}
