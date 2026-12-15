import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { ChecklistProgress, TaskStatus } from '../data/task.models';

/** Task status chip. */
@Component({
  selector: 'lawms-task-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip" [class]="'ts-' + status()" data-testid="task-status">{{ language.t('tasks.status.' + status()) }}</span>`,
})
export class TaskStatusChipComponent {
  readonly status = input.required<TaskStatus>();
  protected readonly language = inject(LanguageService);
}

/** Checklist progress bar "3/5" (green when complete). */
@Component({
  selector: 'lawms-task-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (p().total) {
    <span class="pg" role="img" [attr.aria-label]="language.t('tasks.checklist.progress', { done: p().done, total: p().total })">
      <span class="bar"><span class="fill" [class.full]="full()" [style.width.%]="pct()"></span></span><span class="n ltr">{{ p().done }}/{{ p().total }}</span>
    </span>
  }`,
  styles: `
    :host { display: inline-flex; min-width: 0; }
    .pg { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--lawms-muted); width: 100%; }
    .bar { flex: 1; min-width: 40px; height: 6px; border-radius: 999px; background: var(--lawms-tint); overflow: hidden; }
    .fill { display: block; height: 100%; background: var(--lawms-navy); } .fill.full { background: var(--lawms-green); }
  `,
})
export class TaskProgressComponent {
  readonly p = input.required<ChecklistProgress>();
  protected readonly language = inject(LanguageService);
  protected readonly pct = computed(() => (this.p().total ? Math.round((100 * this.p().done) / this.p().total) : 0));
  protected readonly full = computed(() => this.p().total > 0 && this.p().done === this.p().total);
}

/** The work item a task belongs to, or "standalone task". */
@Component({
  selector: 'lawms-task-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `@if (reference()) {
    <span class="wi-chip item ltr" data-testid="task-item"><lawms-icon name="briefcase" [size]="13" />{{ reference() }}</span>
  } @else { <span class="wi-chip">{{ language.t('tasks.standalone') }}</span> }`,
  styles: `.item { background: #e6eefa; color: var(--lawms-navy); }`,
})
export class TaskItemChipComponent {
  readonly reference = input<string | null | undefined>(null);
  protected readonly language = inject(LanguageService);
}

export const TASK_CHIPS = [TaskStatusChipComponent, TaskProgressComponent, TaskItemChipComponent] as const;
