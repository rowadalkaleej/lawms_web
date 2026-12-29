import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable, firstValueFrom } from 'rxjs';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { AvatarComponent } from '../avatar/avatar.component';
import { WorkItemsApi } from '../../features/work-items/data/work-items.api';
import { PersonOption } from '../../features/work-items/data/work-item.models';

/** A person who shows in the results but can't be picked; the reason is not said (documents, 11 03-design §4). */
export type PickOption = PersonOption & { blocked?: boolean };

export interface PickedState { state: 'ok' | 'will_be_added' | 'refused'; label: string; }

/**
 * Picks people from /api/people (active users who can open work items), with photo, job title and a
 * "not available" badge. `max` 1 = a single pick. `source` replaces the search (closure approvers, mentions).
 */
import { PersonLoad } from '../../features/kpis/data/candidate-loads';
import { LoadChipComponent } from '../../features/kpis/shared/kpi-chips';
@Component({
  selector: 'lawms-wi-person-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatAutocompleteModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent, AvatarComponent, LoadChipComponent],
  template: `
    @if (selected().length >= max()) { <span class="lbl">{{ label() | t }}</span> }
    @if (selected().length) {
      <ul class="chips" [attr.aria-label]="label() | t">
        @for (p of selected(); track p.user.id) {
          <li class="lawms-chip lawms-person" data-testid="picked-person">
            <lawms-avatar [userId]="p.user.id" [name]="name(p)" [gender]="p.user.gender" [photoVersion]="p.user.photoVersion" [size]="22" [decorative]="true" />
            <span>{{ name(p) }}</span>
            @if (loads()[p.user.id]; as l) { <lawms-load-chip [level]="l.level" [percent]="l.percent" /> }
            @if (!p.isAvailable) { <span class="away">{{ 'availability.away' | t }}</span> }
            @if (states()[p.user.id]; as st) {
              <span [class]="'st st-' + st.state" data-testid="picked-state" [attr.data-state]="st.state">{{ st.label }}</span>
            }
            @if (!locked().includes(p.user.id)) {
              <button type="button" (click)="remove(p)" [attr.aria-label]="('common.delete' | t) + ' ' + name(p)"><lawms-icon name="x" [size]="12" /></button>
            }
          </li>
        }
      </ul>
    }
    @if (selected().length < max()) {
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="field">
        <mat-label>{{ label() | t }}</mat-label>
        <input matInput [ngModel]="query()" (ngModelChange)="onInput($event)" (focus)="onFocus()" [matAutocomplete]="ac" autocomplete="off" [attr.data-testid]="testId()" />
        <mat-autocomplete #ac="matAutocomplete" (optionSelected)="add($event.option.value)">
          @for (p of options(); track p.user.id) {
            <mat-option [value]="p" [disabled]="!!p.blocked" data-testid="person-option">
              <span class="opt">
                <lawms-avatar [userId]="p.user.id" [name]="name(p)" [gender]="p.user.gender" [photoVersion]="p.user.photoVersion" [size]="30" [decorative]="true" />
                <span class="txt"><span>{{ name(p) }}</span>@if (title(p)) {<small>{{ title(p) }}</small>}</span>
                @if (loads()[p.user.id]; as l) { <lawms-load-chip [level]="l.level" [percent]="l.percent" /> }
                @if (p.blocked) { <span class="st st-refused" data-testid="person-blocked">{{ 'workItems.people.cantBeAdded' | t }}</span> }
                @else if (!p.isAvailable) { <span class="away">{{ 'availability.away' | t }}</span> }
              </span>
            </mat-option>
          }
        </mat-autocomplete>
      </mat-form-field>
    }
  `,
  styles: `
    :host { display: block; }
    .lbl { display: block; font-size: 12.5px; color: var(--lawms-muted); margin-bottom: 6px; }
    .chips { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .chips li { display: inline-flex; align-items: center; gap: 6px; }
    .chips button { border: 0; background: transparent; color: inherit; cursor: pointer; display: inline-flex; padding: 2px; border-radius: 6px; }
    .away { font-size: 11.5px; background: #feebdb; color: var(--lawms-orange-text); border-radius: 999px; padding: 1px 8px; }
    .st { font-size: 11.5px; border-radius: 999px; padding: 1px 8px; }
    .st-ok { background: #e3f4ea; color: var(--lawms-green-text, #0f7a3a); }
    .st-will_be_added { background: #feebdb; color: var(--lawms-orange-text); }
    .st-refused { background: #fde4e4; color: var(--lawms-red-text); }
    .opt { display: flex; align-items: center; gap: 10px; }
    .txt { display: flex; flex-direction: column; line-height: 1.3; }
    .txt small { color: var(--lawms-muted); font-size: 12px; }
    .field { width: 100%; }
  `,
})
export class PersonPickerComponent {
  readonly selected = model<PersonOption[]>([]);
  readonly max = input(50);
  readonly label = input('workItems.people.add');
  readonly exclude = input<string[]>([]);
  readonly locked = input<string[]>([]);
  readonly testId = input('person-picker');
  /** Optional state per picked person (inbox: has access / will be added / refused, 07 W1), with its translated label. */
  readonly states = input<Record<string, PickedState>>({});
  /** Who may be picked: people holding this permission (tasks use tasks.read, reviewers reviews.perform); null = every active person. */
  readonly permission = input<string | null>('work_items.read');
  /** X9: current load per person id (only given to workload.view holders), shown as a chip next to the name. */
  readonly loads = input<Record<string, PersonLoad>>({});
  /** Replaces /api/people: the list to choose from (filtered locally by name). */
  readonly source = input<(() => Observable<PersonOption[]>) | null>(null);
  /** Replaces the /api/people search with another one, which may mark people who can't be picked. */
  readonly search = input<((q: string) => Observable<PickOption[]>) | null>(null);

  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly query = signal('');
  protected readonly options = signal<PickOption[]>([]);
  private fixed: PersonOption[] | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
  }

  protected name(p: PersonOption): string { return this.language.pick(p.user.fullNameAr, p.user.fullNameEn); }
  protected title(p: PersonOption): string { return this.language.pick(p.jobTitleAr, p.jobTitleEn); }

  protected async onFocus(): Promise<void> {
    const source = this.source();
    if (!source) return;
    this.fixed ??= await firstValueFrom(source()).catch(() => []);
    this.filter(this.query());
  }

  protected onInput(value: string | PersonOption): void {
    if (typeof value !== 'string') return;
    this.query.set(value);
    if (this.source()) { this.filter(value); return; }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const q = value.trim();
      if (q.length < 2) { this.options.set([]); return; }
      try {
        const people = await firstValueFrom(this.search()?.(q) ?? this.api.people(q, this.permission()));
        this.options.set(this.notTaken(people));
      } catch {
        this.options.set([]);
      }
    }, 250);
  }

  protected add(p: PersonOption): void {
    this.selected.set([...this.selected(), p]);
    this.query.set('');
    this.options.set([]);
  }

  protected remove(p: PersonOption): void {
    this.selected.set(this.selected().filter((x) => x.user.id !== p.user.id));
  }

  private filter(text: string): void {
    const q = text.trim().toLowerCase();
    const all = this.notTaken(this.fixed ?? []);
    this.options.set(q ? all.filter((p) => `${p.user.fullNameAr} ${p.user.fullNameEn}`.toLowerCase().includes(q)) : all);
  }

  private notTaken(people: PickOption[]): PickOption[] {
    const taken = new Set([...this.selected().map((p) => p.user.id), ...this.exclude()]);
    return people.filter((p) => !taken.has(p.user.id));
  }
}
