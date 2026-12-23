import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemListItem } from '../../work-items/data/work-item.models';
import { WorkItemsApi } from '../../work-items/data/work-items.api';

export interface LetterItemPick { id: string; reference: string; title: string | null; }

/** Picks one work item by reference or title. `openOnly` offers open items (a new letter or follow-up can't go on a finished one). */
@Component({
  selector: 'lawms-letter-item-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatAutocompleteModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent],
  template: `
    @if (item(); as w) {
      <span class="lbl">{{ label() | t }}</span>
      <span class="lawms-chip" [attr.data-testid]="testId() + '-picked'"><lawms-icon name="briefcase" [size]="14" /><b class="ltr">{{ w.reference }}</b>@if (w.title) { <span class="ttl">{{ w.title }}</span> }
        @if (!locked()) { <button type="button" (click)="item.set(null)" [attr.aria-label]="('common.delete' | t) + ' ' + w.reference"><lawms-icon name="x" [size]="12" /></button> }</span>
    } @else {
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>{{ label() | t }}@if (optional()) { ({{ 'common.optional' | t }})}</mat-label>
        <input matInput [ngModel]="query()" (ngModelChange)="onInput($event)" [matAutocomplete]="ac" autocomplete="off" [attr.data-testid]="testId()" />
        <mat-autocomplete #ac="matAutocomplete" (optionSelected)="pick($event.option.value)">
          @for (i of options(); track i.id) { <mat-option [value]="i" [attr.data-testid]="testId() + '-option'"><b class="ltr">{{ i.reference }}</b> · {{ i.title }}</mat-option> }
        </mat-autocomplete>
        @if (unpicked()) { <mat-hint [attr.data-testid]="testId() + '-unpicked'">{{ 'correspondence.pickItem' | t }}</mat-hint> } @else if (hint()) { <mat-hint>{{ hint()! | t }}</mat-hint> }
      </mat-form-field>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    mat-form-field { width: 100%; }
    .lbl { font-size: 12.5px; color: var(--lawms-muted); }
    .lawms-chip { display: inline-flex; gap: 6px; align-items: center; width: fit-content; max-width: 100%; }
    .ttl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    button { border: 0; background: transparent; cursor: pointer; display: inline-flex; padding: 2px; color: inherit; }
  `,
})
export class LetterItemPickerComponent {
  readonly item = model<LetterItemPick | null>(null);
  readonly label = input('correspondence.fields.workItem');
  readonly hint = input<string | null>(null);
  readonly optional = input(true);
  readonly locked = input(false);
  readonly openOnly = input(true);
  readonly testId = input('letter-item');
  /** Text was typed but no work item was picked: saving now would drop it, and with it the letter's confidentiality. */
  readonly unpicked = model(false);
  private readonly api = inject(WorkItemsApi);
  protected readonly query = signal('');
  protected readonly options = signal<WorkItemListItem[]>([]);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() { inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer)); }

  protected onInput(value: string | WorkItemListItem): void {
    if (typeof value !== 'string') return;
    this.query.set(value);
    this.unpicked.set(value.trim() !== '');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const q = value.trim();
      if (q.length < 2) { this.options.set([]); return; }
      const r = await firstValueFrom(this.api.list({ tab: this.openOnly() ? 'active' : 'all', q, page: 1, pageSize: 10 })).catch(() => null);
      if (this.query().trim() === q) this.options.set(r?.items ?? []);
    }, 250);
  }

  protected pick(i: WorkItemListItem): void {
    this.item.set({ id: i.id, reference: i.reference, title: i.title });
    this.query.set('');
    this.unpicked.set(false);
    this.options.set([]);
  }
}
