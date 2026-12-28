import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemsStore } from '../data/work-items.store';
import { Confidentiality, LEVELS, PRIORITIES, PersonOption, WorkItemDetail, WorkItemPriority } from '../data/work-item.models';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';

export interface WorkItemFormValue {
  title: string; description: string | null; categoryId: string; priority: WorkItemPriority; startDate: string; dueDate: string;
  confidentiality: Confidentiality; owner: PersonOption | null; members: PersonOption[]; viewers: PersonOption[];
  /** Restricted with nobody else on it: the writer must confirm "only me" (feature 11, 09 RR1). */
  alone: boolean; onlyMe: boolean;
}

const LEVEL_ICON = { internal: 'globe', restricted: 'lock' } as const;

/** The work item fields, for "New work item" (panel or page) and "Edit details" (dialog: no owner, people or level). */
@Component({
  selector: 'lawms-wi-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatRadioModule, MatSelectModule, TranslatePipe, IconComponent, PersonPickerComponent],
  template: `
    <div class="form">
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.fields.title' | t }}</mat-label>
        <input matInput required maxlength="300" [ngModel]="v().title" (ngModelChange)="patch({ title: $event })" data-testid="wi-title" />
        @if (errors()['title']) { <mat-error>{{ errors()['title'] }}</mat-error> }
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'workItems.fields.description' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="3" maxlength="8000" [ngModel]="v().description ?? ''" (ngModelChange)="patch({ description: $event })" [placeholder]="'workItems.create.descriptionHint' | t" data-testid="wi-description"></textarea>
      </mat-form-field>
      <div class="two">
        <mat-form-field appearance="outline">
          <mat-label>{{ 'workItems.fields.category' | t }}</mat-label>
          <mat-select required [ngModel]="v().categoryId" (ngModelChange)="patch({ categoryId: $event })" data-testid="wi-category">
            @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'workItems.fields.priority' | t }}</mat-label>
          <mat-select [ngModel]="v().priority" (ngModelChange)="patch({ priority: $event })" data-testid="wi-priority-select">
            @for (p of PRIORITIES; track p) { <mat-option [value]="p">{{ 'workItems.priority.' + p | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
      </div>
      @if (mode() === 'create') {
        <lawms-wi-person-picker [max]="1" label="workItems.fields.owner" [selected]="ownerList()" (selectedChange)="patch({ owner: $event[0] ?? null })" testId="wi-owner" />
      }
      <div class="two">
        <label class="date"><span>{{ 'workItems.fields.startDate' | t }}</span>
          <input type="date" [value]="v().startDate" (change)="setStart($any($event.target).value)" data-testid="wi-start" /></label>
        <label class="date"><span>{{ 'workItems.fields.dueDate' | t }}</span>
          <input type="date" [value]="v().dueDate" [min]="v().startDate" (change)="patch({ dueDate: $any($event.target).value })" data-testid="wi-due" />
          @if (mode() === 'create') { <small>{{ 'workItems.create.dueHint' | t: { days: defaultDays() } }}</small> }</label>
      </div>
      @if (mode() === 'create') {
        <fieldset class="levels">
          <legend>{{ 'workItems.fields.confidentiality' | t }}</legend>
          <mat-radio-group [ngModel]="v().confidentiality" (ngModelChange)="patch({ confidentiality: $event })" class="lv-grid">
            @for (l of LEVELS; track l) {
              <mat-radio-button [value]="l" [class]="'lv lv-' + l" [class.on]="v().confidentiality === l" [attr.data-testid]="'level-' + l">
                <span class="lt"><span class="ln"><lawms-icon [name]="LEVEL_ICON[l]" [size]="15" />{{ 'workItems.level.' + l | t }}</span>
                  <small>{{ 'workItems.levelHelp.' + l | t }}</small></span>
              </mat-radio-button>
            }
          </mat-radio-group>
        </fieldset>
        <lawms-wi-person-picker label="workItems.people.members" [selected]="v().members" (selectedChange)="patch({ members: $event })" [exclude]="taken('members')" [permission]="pickPermission()" testId="wi-members" />
        <p class="hint">{{ 'workItems.create.membersHint' | t }}</p>
        @if (v().confidentiality !== 'internal') {
          <lawms-wi-person-picker label="workItems.people.viewers" [selected]="v().viewers" (selectedChange)="patch({ viewers: $event })" [exclude]="taken('viewers')" [permission]="pickPermission()" testId="wi-viewers" />
          <p class="hint">{{ 'workItems.create.viewersHint' | t }}</p>
          @if (v().alone) { <mat-checkbox [ngModel]="v().onlyMe" (ngModelChange)="patch({ onlyMe: $event })" data-testid="wi-only-me">{{ 'workItems.create.onlyMe' | t }}</mat-checkbox> }
        }
      }
    </div>
  `,
  styles: `
    .form { display: flex; flex-direction: column; gap: 12px; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    mat-form-field { width: 100%; }
    .date { display: flex; flex-direction: column; gap: 4px; font-size: 13.5px; color: var(--lawms-muted); }
    .date input { height: 48px; border: 1px solid #c9d3e3; border-radius: 12px; padding: 0 12px; font: inherit; color: var(--lawms-ink); }
    .date small { font-size: 12px; }
    .levels { border: 0; padding: 0; margin: 0; }
    .levels legend { font-size: 14px; font-weight: 500; margin-bottom: 6px; }
    .lv-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .lv { display: flex; gap: 4px; align-items: flex-start; border: 1px solid #c9d3e3; border-radius: 16px; padding: 8px 8px 10px 4px; cursor: pointer; }
    .lv.on { border: 2px solid var(--lawms-navy); background: #f6f9fe; }
    .lt { display: flex; flex-direction: column; gap: 2px; padding-top: 10px; }
    .ln { display: inline-flex; gap: 5px; align-items: center; font-weight: 600; }
    .lv-restricted .ln { color: var(--lawms-red-text); }
    .lt small { font-size: 12.5px; color: var(--lawms-muted); line-height: 1.5; }
    .hint { margin: -6px 0 0; font-size: 12.5px; color: var(--lawms-muted); }
    @media (max-width: 560px) { .two, .lv-grid { grid-template-columns: 1fr; } }
  `,
})
export class WorkItemFormComponent {
  readonly mode = input<'create' | 'edit'>('create');
  readonly item = input<WorkItemDetail | null>(null);
  readonly errors = input<Record<string, string>>({});
  readonly value = output<WorkItemFormValue>();

  private readonly store = inject(WorkItemsStore);
  private readonly auth = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly LEVELS = LEVELS;
  protected readonly LEVEL_ICON = LEVEL_ICON;
  protected readonly categories = computed(() => this.store.categories());
  protected readonly defaultDays = computed(() => this.store.meta()?.defaultDueDays ?? 30);
  protected readonly v = signal<WorkItemFormValue>(this.blank());
  /** Being named on a restricted item is enough to read it; an internal one needs the permission. */
  protected readonly pickPermission = computed(() => (this.v().confidentiality === 'internal' ? 'work_items.read' : null));
  protected readonly ownerList = computed(() => (this.v().owner ? [this.v().owner!] : []));

  constructor() {
    void this.store.ensureMeta().then((m) => {
      if (this.mode() === 'create' && !this.item()) this.patch({ startDate: m.today, dueDate: addDays(m.today, m.defaultDueDays) });
    }).catch(() => undefined);
    effect(() => {
      const item = this.item();
      if (!item) return;
      untracked(() => this.patch({
        title: item.title, description: item.description, categoryId: item.category.id, priority: item.priority,
        startDate: item.startDate, dueDate: item.dueDate, confidentiality: item.confidentiality,
      }));
    });
  }

  protected patch(p: Partial<WorkItemFormValue>): void {
    this.v.update((v) => {
      const n = { ...v, ...p };
      const alone = n.confidentiality !== 'internal' && !n.members.length && !n.viewers.length && n.owner?.user.id === this.auth.user()?.id;
      return { ...n, alone, onlyMe: alone && n.onlyMe };
    });
    this.value.emit(this.v());
  }

  /** Changing the start moves the due date by the same amount (keeps the default span). */
  protected setStart(start: string): void {
    const v = this.v();
    if (!start) return;
    const span = v.startDate && v.dueDate ? daysBetween(v.startDate, v.dueDate) : this.defaultDays();
    this.patch({ startDate: start, dueDate: addDays(start, Math.max(0, span)) });
  }

  /** People already chosen elsewhere in the form (one row per person on an item). */
  protected taken(list: 'members' | 'viewers'): string[] {
    const v = this.v();
    const other = list === 'members' ? v.viewers : v.members;
    return [...(v.owner ? [v.owner.user.id] : []), ...other.map((p) => p.user.id)];
  }

  private blank(): WorkItemFormValue {
    const me = this.auth.user();
    const owner: PersonOption | null = me ? {
      user: { id: me.id, fullNameEn: `${me.firstNameEn} ${me.lastNameEn}`, fullNameAr: `${me.firstNameAr} ${me.lastNameAr}`, gender: me.gender, photoVersion: me.photoVersion },
      jobTitleEn: me.jobTitleEn, jobTitleAr: me.jobTitleAr, isAvailable: me.isAvailable ?? true,
    } : null;
    return { title: '', description: null, categoryId: '', priority: 'medium', startDate: '', dueDate: '', confidentiality: 'internal', owner, members: [], viewers: [], alone: false, onlyMe: false };
  }
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);
}
