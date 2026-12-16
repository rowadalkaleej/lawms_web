import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { WorkItemListItem } from '../../work-items/data/work-item.models';
import { candidateLoads } from '../../kpis/data/candidate-loads';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { addDays } from '../data/task-query';
import { COMPLEXITIES, PRIORITIES, PersonOption, TaskComplexity, TaskDetail, TaskPriority } from '../data/task.models';
import { TasksApi } from '../data/tasks.api';
import { TasksStore } from '../data/tasks.store';
import { notOnItem } from '../dialogs/task-dialogs';
import { MarkdownEditorComponent } from '../shared/markdown-editor.component';

/** The work item a new task is created on (from the item's Tasks section). */
export interface WorkItemPick { id: string; reference: string; title: string; }

/**
 * New task (design row 6 A: one long form in the side panel; a page on phones). The description has a Markdown
 * editor with a toolbar and preview (owner's ask, "like Jira"). Hidden-until-start and repeat are mutually exclusive.
 */
@Component({
  selector: 'lawms-create-task',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, RouterLink,
    TranslatePipe, IconComponent, PersonPickerComponent, MarkdownEditorComponent,
  ],
  host: { '[class.in-panel]': 'inPanel()' },
  templateUrl: './create-task.component.html',
  styleUrl: './create-task.component.scss',
})
export class CreateTaskComponent {
  readonly inPanel = input(false);
  /** Subtask of this task (same work item). */
  readonly parent = input<TaskDetail | null>(null);
  /** Preset work item. */
  readonly workItem = input<WorkItemPick | null>(null);

  private readonly api = inject(TasksApi);
  private readonly workItems = inject(WorkItemsApi);
  protected readonly store = inject(TasksStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly COMPLEXITIES = COMPLEXITIES;

  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly typeId = signal('');
  protected readonly item = signal<WorkItemPick | null>(null);
  protected readonly itemQuery = signal('');
  protected readonly itemOptions = signal<WorkItemListItem[]>([]);
  protected readonly assignee = signal<PersonOption[]>([]);
  /** X9: load chips in the assignee picker (workload.view only), for the chosen work item. */
  protected readonly loads = candidateLoads(computed(() => (this.item() ? { workItemId: this.item()!.id } : {})));
  protected readonly priority = signal<TaskPriority>('medium');
  protected readonly complexity = signal<TaskComplexity>('moderate');
  protected readonly startDate = signal('');
  protected readonly dueDate = signal('');
  protected readonly estimated = signal<number | null>(null);
  protected readonly requiresReview = signal(false);
  protected readonly reviewer = signal<PersonOption[]>([]);
  protected readonly participants = signal<PersonOption[]>([]);
  protected readonly hidden = signal(false);
  protected readonly repeat = signal(false);
  protected readonly frequency = signal<'weekly' | 'monthly'>('weekly');
  protected readonly dayValue = signal(0);
  protected readonly endsOn = signal('');
  protected readonly lines = signal<string[]>([]);
  protected readonly newLine = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly confirmAdd = signal(false);
  private itemTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly today = computed(() => this.store.meta()?.today ?? new Date().toISOString().slice(0, 10));
  protected readonly canAssign = computed(() => this.store.meta()?.canAssign ?? false);
  /** Hidden-until-start needs a start after today; a repeating task needs a due date (Q16). */
  protected readonly canHide = computed(() => !!this.startDate() && this.startDate() > this.today() && !this.repeat());
  protected readonly canRepeat = computed(() => !!this.dueDate() && !this.hidden() && !this.parent());
  protected readonly valid = computed(() => this.title().trim().length >= 3 && !!this.typeId());

  constructor() {
    void this.store.ensureMeta().then((m) => {
      this.requiresReview.set(m.defaultRequiresReview);
      if (!this.typeId() && m.types[0]) this.typeId.set(m.types.find((t) => t.isActive)?.id ?? m.types[0].id);
      if (!this.startDate()) this.startDate.set(m.today);
    }).catch(() => undefined);
    queueMicrotask(() => {
      const p = this.parent();
      const w = this.workItem();
      if (p?.workItem) this.item.set({ id: p.workItem.id, reference: p.workItem.reference, title: p.workItem.title ?? '' });
      else if (w) this.item.set(w);
    });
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
  protected pickItem(i: WorkItemListItem): void { this.item.set({ id: i.id, reference: i.reference, title: i.title }); this.itemQuery.set(''); this.itemOptions.set([]); }
  protected clearItem(): void { this.item.set(null); this.confirmAdd.set(false); }

  protected addLine(): void {
    const t = this.newLine().trim();
    if (!t) return;
    this.lines.update((l) => [...l, t]);
    this.newLine.set('');
  }
  protected removeLine(i: number): void { this.lines.update((l) => l.filter((_, x) => x !== i)); }

  protected setDue(v: string): void {
    this.dueDate.set(v);
    if (v) this.dayValue.set(this.frequency() === 'weekly' ? new Date(`${v}T00:00:00`).getDay() : Number(v.slice(8)));
    else this.repeat.set(false);
  }

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});
    const pending = this.newLine().trim();
    const checklist = pending ? [...this.lines(), pending] : this.lines();
    try {
      const r = await firstValueFrom(this.api.create({
        title: this.title().trim(), description: this.description().trim() || null, typeId: this.typeId(), workItemId: this.item()?.id ?? null,
        parentId: this.parent()?.id ?? null, assigneeId: this.assignee()[0]?.user.id ?? (this.canAssign() ? null : this.auth.user()?.id ?? null),
        requiresReview: this.requiresReview(), reviewerId: this.requiresReview() ? this.reviewer()[0]?.user.id ?? null : null,
        participantIds: this.participants().map((p) => p.user.id), priority: this.priority(), complexity: this.complexity(),
        startDate: this.startDate() || null, dueDate: this.dueDate() || null, estimatedHours: this.estimated(), checklist: checklist.length ? checklist : null,
        recurrence: this.repeat() && this.canRepeat() ? { frequency: this.frequency(), dayValue: Number(this.dayValue()), endsOn: this.endsOn() || null } : null,
        keepHiddenUntilStart: this.hidden() && this.canHide(), confirmAddToWorkItem: this.confirmAdd(),
      }));
      this.store.notifyChanged(r.reference);
      const added = r.addedToWorkItem.length ? ` ${this.language.t('tasks.t4.added', { names: r.addedToWorkItem.map((u) => this.language.pick(u.fullNameAr, u.fullNameEn)).join('، ') })}` : '';
      this.snack.open(this.language.t('tasks.create.done', { reference: r.reference }) + added, undefined, { duration: 6000 });
      if (this.inPanel()) {
        this.panel.close();
        void this.router.navigate(['/tasks', r.reference]);
      } else {
        void this.router.navigate(['/tasks', r.reference], { replaceUrl: true });
      }
    } catch (e) {
      const t4 = notOnItem(e);
      if (t4?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else { this.error.set(errorMessage(this.language, e)); this.errors.set(fieldErrors(e)); }
    } finally {
      this.busy.set(false);
    }
  }

  protected cancel(): void {
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate(['/tasks']);
  }

  protected readonly addDays = addDays;
  protected readonly monthDays = Array.from({ length: 31 }, (_, i) => i + 1);
}
