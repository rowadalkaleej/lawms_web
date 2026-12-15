import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { formatShortDate } from '../../../core/util/format';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { CHIPS } from '../../work-items/shared/chips';
import { Confidentiality } from '../../work-items/data/work-item.models';
import { TaskCard, TaskStatus } from '../data/task.models';
import { TASK_CHIPS } from '../shared/task-chips';

/**
 * Board card (design row 3 B, "rich"): item chip, confidentiality, priority, title, checklist bar, assignee,
 * counts (comments, files, open subtasks), repeat mark and due date. The "Move to…" menu is the keyboard way
 * to move a card (06-frontend §4).
 */
@Component({
  selector: 'lawms-task-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatMenuModule, TranslatePipe, IconComponent, AvatarComponent, ...CHIPS, ...TASK_CHIPS],
  template: `
    @let c = card();
    <article class="card" [class.on]="selected()" [attr.data-testid]="'card-' + c.reference" [attr.data-status]="c.status">
      <div class="top">
        <lawms-task-item [reference]="c.workItem?.reference" />
        @if (c.workItem && c.workItem.confidentiality !== 'internal') { <lawms-wi-level [level]="level()" /> }
        <span class="grow"></span>
        @if (c.priority !== 'medium' || !compact()) { <lawms-wi-priority [priority]="c.priority" /> }
      </div>
      <a class="ttl" [href]="'/tasks/' + c.reference" (click)="onOpen($event)" data-testid="card-open">
        @if (c.isSubtask) { <lawms-icon name="tasks" [size]="13" class="sub" [label]="'tasks.subtask' | t" /> }{{ c.title }}</a>
      <span class="ref ltr">{{ c.reference }}</span>
      @if (c.checklist.total) { <lawms-task-progress [p]="c.checklist" /> }
      <div class="foot">
        @if (c.assignee; as a) {
          <lawms-avatar [userId]="a.id" [name]="language.pick(a.fullNameAr, a.fullNameEn)" [gender]="a.gender" [photoVersion]="a.photoVersion" [size]="26" [title]="language.pick(a.fullNameAr, a.fullNameEn)" />
        } @else { <span class="nobody" [title]="'tasks.unassigned' | t"><lawms-icon name="user" [size]="14" /></span> }
        @if (c.comments) { <span class="cnt" [title]="'tasks.counts.comments' | t"><lawms-icon name="message" [size]="13" />{{ c.comments }}</span> }
        @if (c.attachments) { <span class="cnt" [title]="'tasks.counts.files' | t"><lawms-icon name="paperclip" [size]="13" />{{ c.attachments }}</span> }
        @if (c.subtasks) { <span class="cnt" [title]="'tasks.counts.subtasks' | t"><lawms-icon name="tasks" [size]="13" />{{ c.subtasks }}</span> }
        @if (c.recurring) { <span class="cnt" [title]="'tasks.recurring' | t"><lawms-icon name="refresh" [size]="13" /></span> }
        @if (c.requiresReview) { <span class="cnt" [title]="'tasks.needsReview' | t"><lawms-icon name="approve" [size]="13" /></span> }
        <span class="grow"></span>
        @if (c.dueDate) {
          <span class="due" [class.late]="c.overdue" [class.today]="!c.overdue && c.dueDate === today()" data-testid="card-due">
            <lawms-icon [name]="c.overdue || c.dueDate === today() ? 'clock' : 'calendar'" [size]="13" />{{ dueText() }}</span>
        }
        @if (c.allowedMoves.length) {
          <button type="button" class="mv" [matMenuTriggerFor]="moveMenu" [attr.aria-label]="'tasks.board.moveTo' | t" data-testid="card-move"><lawms-icon name="more" [size]="16" /></button>
          <mat-menu #moveMenu="matMenu">
            <span class="mh">{{ 'tasks.board.moveTo' | t }}</span>
            @for (m of c.allowedMoves; track m) {
              <button mat-menu-item type="button" (click)="move.emit(m)" [attr.data-testid]="'move-' + m">{{ 'tasks.status.' + m | t }}</button>
            }
          </mat-menu>
        }
      </div>
    </article>
  `,
  styles: `
    :host { display: block; }
    .card { background: #fff; border-radius: 14px; padding: 12px 12px 10px; box-shadow: 0 1px 2px rgba(14, 35, 80, .08), 0 2px 8px rgba(14, 35, 80, .05); display: flex; flex-direction: column; gap: 7px; cursor: grab; border: 1px solid transparent; }
    .card.on { border-color: var(--lawms-navy); }
    .top { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .grow { flex: 1; }
    .ttl { color: var(--lawms-ink); font-weight: 600; font-size: 14.5px; line-height: 1.5; text-decoration: none; }
    .ttl:hover { color: var(--lawms-navy); text-decoration: underline; }
    .sub { display: inline-flex; vertical-align: -2px; margin-inline-end: 4px; color: var(--lawms-muted); }
    .ref { font-size: 12px; color: var(--lawms-muted); margin-top: -4px; }
    .foot { display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--lawms-line); padding-top: 8px; font-size: 12.5px; color: var(--lawms-muted); }
    .cnt { display: inline-flex; align-items: center; gap: 3px; }
    .nobody { width: 26px; height: 26px; border-radius: 50%; border: 1px dashed #b8c4dd; display: inline-flex; align-items: center; justify-content: center; }
    .due { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
    .due.late { color: var(--lawms-red-text); font-weight: 700; }
    .due.today { color: var(--lawms-orange-text); font-weight: 700; }
    .mv { border: 0; background: transparent; cursor: pointer; display: inline-flex; padding: 2px; border-radius: 6px; color: var(--lawms-muted); }
    .mv:hover { background: var(--lawms-tint); }
    .mh { display: block; padding: 8px 16px 4px; font-size: 12px; color: var(--lawms-muted); }
  `,
})
export class TaskCardComponent {
  readonly card = input.required<TaskCard>();
  readonly today = input('');
  readonly selected = input(false);
  readonly compact = input(false);
  readonly open = output<void>();
  readonly move = output<TaskStatus>();
  protected readonly language = inject(LanguageService);
  protected readonly level = computed(() => (this.card().workItem?.confidentiality ?? 'internal') as Confidentiality);
  protected readonly dueText = computed(() => {
    const c = this.card();
    if (!c.dueDate) return '';
    const t = this.today();
    if (c.dueDate === t) return this.language.t('tasks.due.today');
    if (t && c.dueDate === yesterday(t)) return this.language.t('tasks.due.yesterday');
    return formatShortDate(c.dueDate, this.language.lang());
  });

  protected onOpen(e: MouseEvent): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open.emit();
  }
}

function yesterday(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
