import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { Observable, firstValueFrom, fromEvent, interval } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { CreateTaskComponent } from '../create/create-task.component';
import { BoardColumn, BoardQuery, PRIORITIES, SCOPES, TaskCard, TaskCounts, TaskScope, TaskStatus } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { TaskDetailComponent } from '../detail/task-detail.component';
import { TaskViewsComponent } from '../shared/task-views.component';
import { BoardMove, boardMove, moveNeedsInput } from './board-moves';
import { TaskCardComponent } from './task-card.component';

const COUNT_KEY: Partial<Record<TaskScope, keyof TaskCounts>> = {
  mine: 'mine', created: 'created', review: 'review', my_items: 'myItems', participating: 'participating', overdue: 'overdue',
  unassigned: 'unassigned', all: 'all',
};
/** Scheduled tasks are not on the board (they have no column). */
const BOARD_SCOPES = SCOPES.filter((s) => s !== 'scheduled');

export function boardQueryFromParams(p: Params): BoardQuery {
  const scope = (BOARD_SCOPES as readonly string[]).includes(p['scope']) ? (p['scope'] as TaskScope) : 'mine';
  const priority = typeof p['priority'] === 'string' && p['priority'] ? (p['priority'] as string).split(',') : undefined;
  return { scope, q: p['q'] || undefined, priority, workItemId: p['workItemId'] || undefined, showOnHold: p['hold'] !== '0' };
}
export function boardParamsFromQuery(q: BoardQuery): Params {
  return {
    scope: q.scope === 'mine' ? null : q.scope, q: q.q || null, priority: q.priority?.length ? q.priority.join(',') : null,
    workItemId: q.workItemId || null, hold: q.showOnHold ? null : '0',
  };
}

/**
 * Task board (design row 2 A: classic columns; cards row 3 B). Drag a card to another column: the column takes it
 * only when the card's allowedMoves (from the server) has that status. The card moves at once and springs back
 * with the server's message if the move fails. Hold and reopen ask for a reason first, a submission for a note.
 */
@Component({
  selector: 'lawms-task-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkDropListGroup, CdkDropList, CdkDrag, CdkDragPlaceholder, FormsModule, MatButtonModule, MatMenuModule, TranslatePipe, IconComponent, TaskViewsComponent, TaskCardComponent],
  templateUrl: './task-board.component.html',
  styleUrl: './task-board.component.scss',
})
export class TaskBoardComponent {
  private readonly api = inject(TasksApi);
  protected readonly store = inject(TasksStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly PRIORITIES = PRIORITIES;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly query = computed(() => boardQueryFromParams(this.params()));
  protected readonly columns = signal<BoardColumn[]>([]);
  protected readonly counts = signal<TaskCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly moving = signal<string | null>(null);
  /** Status of the card being dragged (columns it may not enter are dimmed). */
  protected readonly dragging = signal<TaskCard | null>(null);
  protected readonly canCreate = computed(() => this.store.meta()?.canCreate ?? false);
  protected readonly today = computed(() => this.store.meta()?.today ?? new Date().toISOString().slice(0, 10));
  protected readonly scopes = computed(() => BOARD_SCOPES.filter((s) => { const c = this.counts(); const k = COUNT_KEY[s]; return !c || !k || c[k] !== null; }));
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const q = this.query();
      untracked(() => { this.searchText.set(q.q ?? ''); void this.load(q); });
    });
    this.store.changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query(), true));
    interval(60_000).pipe(takeUntilDestroyed()).subscribe(() => {
      // Background tabs do not poll (server load with many open boards); the next tick after the tab is shown refreshes.
      if (document.visibilityState === 'visible' && !this.dragging() && !this.moving()) void this.load(this.query(), true);
    });
  }

  protected count(s: TaskScope): number | null { const c = this.counts(); const k = COUNT_KEY[s]; return c && k ? c[k] : null; }
  protected setScope(scope: TaskScope): void { this.navigate({ ...this.query(), scope }); }
  protected togglePriority(p: string): void {
    const cur = this.query().priority ?? [];
    this.navigate({ ...this.query(), priority: cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p] });
  }
  protected setHold(show: boolean): void { this.navigate({ ...this.query(), showOnHold: show }); }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined }), 300);
  }

  protected open(reference: string): void {
    this.panel.open({ component: TaskDetailComponent, inputs: { reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', reference] });
  }
  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }

  protected create(): void {
    if (this.viewport.phone()) { void this.router.navigate(['/tasks/new']); return; }
    this.panel.open({ component: CreateTaskComponent, inputs: { inPanel: true }, title: 'tasks.create.title', fullPageUrl: ['/tasks/new'] });
  }

  /** A column takes a card only when the server allows that move (06-frontend §4). */
  protected readonly canEnter = (drag: CdkDrag<TaskCard>, drop: CdkDropList<TaskStatus>): boolean =>
    drag.data.status === drop.data || drag.data.allowedMoves.includes(drop.data);

  protected refused(status: TaskStatus): boolean {
    const d = this.dragging();
    return !!d && d.status !== status && !d.allowedMoves.includes(status);
  }

  protected onDrop(e: CdkDragDrop<TaskStatus, TaskStatus, TaskCard>): void {
    this.dragging.set(null);
    if (e.previousContainer === e.container) return;
    void this.moveCard(e.item.data, e.container.data);
  }

  /** Runs a move (drag or "Move to…"): asks for text when needed, moves the card at once, rolls back on failure. */
  protected async moveCard(card: TaskCard, to: TaskStatus): Promise<void> {
    const move = boardMove(card.status, to);
    if (!move || !card.allowedMoves.includes(to)) return;
    const need = moveNeedsInput(move);
    if (need) {
      const ok = await this.ask(move, need === 'reason', (text) => { this.place(card, to); return this.call(card, move, text); });
      if (!ok) { await this.load(this.query(), true); return; }
      this.done(card, to);
      return;
    }
    let call: Observable<unknown> | null = null;
    if (move === 'back_from_review') {
      const detail = await firstValueFrom(this.api.get(card.reference)).catch(() => null);
      if (detail?.allowedActions.includes('withdraw_review')) call = this.api.status(card.id, 'withdraw-review', card.version);
      else {
        const ok = await this.ask('request_changes', true, (text) => { this.place(card, to); return this.api.review(card.id, 'changes', text, card.version); });
        if (!ok) { await this.load(this.query(), true); return; }
        this.done(card, to);
        return;
      }
    }
    this.moving.set(card.id);
    this.place(card, to);
    try {
      await firstValueFrom(call ?? this.call(card, move, null));
      this.done(card, to);
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), this.language.t('common.close'), { duration: 8000 });
      await this.load(this.query(), true);
    } finally {
      this.moving.set(null);
    }
  }

  private call(card: TaskCard, move: BoardMove, text: string | null): Observable<unknown> {
    switch (move) {
      case 'start': return this.api.status(card.id, 'start', card.version);
      case 'complete': return this.api.status(card.id, 'complete', card.version);
      case 'resume': return this.api.status(card.id, 'resume', card.version);
      case 'hold': return this.api.status(card.id, 'hold', card.version, text);
      case 'reopen': return this.api.status(card.id, 'reopen', card.version, text);
      case 'submit_review': return this.api.submitReview(card.id, text, card.version);
      case 'approve': return this.api.review(card.id, 'approve', null, card.version);
      case 'back_from_review': return this.api.status(card.id, 'withdraw-review', card.version);
    }
  }

  private ask(action: string, required: boolean, run: (text: string | null) => Observable<unknown>): Promise<boolean> {
    const data: ReasonDialogData = {
      title: `tasks.dialog.${action}.title`, confirm: `tasks.dialog.${action}.confirm`, body: `tasks.dialog.${action}.body`, required,
      label: required ? undefined : 'tasks.fields.note', run: (t) => firstValueFrom(run(t)),
    };
    return firstValueFrom(this.dialog.open(ReasonDialogComponent, { data, width: '520px' }).afterClosed()).then((r) => !!r);
  }

  private done(card: TaskCard, to: TaskStatus): void {
    this.snack.open(this.language.t('tasks.board.moved', { reference: card.reference, status: this.language.t(`tasks.status.${to}`) }), undefined, { duration: 3000 });
    this.store.notifyChanged(card.reference);
  }

  /** Optimistic move: the card leaves its column and joins the target one (top). */
  private place(card: TaskCard, to: TaskStatus): void {
    this.columns.update((cols) => cols.map((c) => {
      if (c.status === card.status) return { ...c, total: c.total - 1, cards: c.cards.filter((x) => x.id !== card.id) };
      if (c.status === to) return { ...c, total: c.total + 1, cards: [{ ...card, status: to, allowedMoves: [] }, ...c.cards] };
      return c;
    }));
  }

  protected async more(col: BoardColumn): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.board(this.query(), col.status, col.cards.length));
      const next = r.columns[0];
      if (!next) return;
      this.columns.update((cols) => cols.map((c) => (c.status === col.status ? { ...c, cards: [...c.cards, ...next.cards], hasMore: next.hasMore, total: next.total } : c)));
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  private navigate(q: BoardQuery): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: boardParamsFromQuery(q) });
  }

  private async load(q: BoardQuery, quiet = false): Promise<void> {
    const id = ++this.requestId;
    if (!quiet) this.loading.set(true);
    this.error.set('');
    firstValueFrom(this.api.counts({ scope: q.scope, q: q.q, priority: q.priority, page: 1, pageSize: 1 }))
      .then((c) => id === this.requestId && this.counts.set(c)).catch(() => undefined);
    try {
      const r = await firstValueFrom(this.api.board(q));
      if (id === this.requestId) this.columns.set(r.columns);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
