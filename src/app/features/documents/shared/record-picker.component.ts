import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable, firstValueFrom, forkJoin, map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { CorrespondenceApi } from '../../correspondence/data/correspondence.api';
import { ReportsApi } from '../../reports/data/reports.api';
import { TaskScope } from '../../tasks/data/task.models';
import { TasksApi } from '../../tasks/data/tasks.api';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { Confidentiality, DOCUMENT_LINK_KINDS, DocumentLinkKind, DocumentRecordPick } from '../data/document.models';
import { LINK_ICONS } from './document-chips';

const READ: Record<DocumentLinkKind, string> = { work_item: P.workItems.read, task: P.tasks.read, report: P.reports.read, correspondence: P.correspondence.read };
const OPEN_TASKS = ['todo', 'in_progress', 'in_review', 'on_hold'];
const PAGE = { page: 1, pageSize: 10 };

/**
 * Picks one open record to link a document to: its kind first, then by reference or title. Only kinds the person may read are offered, and
 * only open records (LK3); the server checks both again.
 */
@Component({
  selector: 'lawms-document-record-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatAutocompleteModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe, IconComponent],
  template: `
    @if (record(); as r) {
      <span class="lbl">{{ 'documents.fields.link' | t }}</span>
      <span class="lawms-chip" [attr.data-testid]="testId() + '-picked'"><lawms-icon [name]="icons[r.kind]" [size]="14" [label]="'documents.linkKind.' + r.kind | t" /><b class="ltr">{{ r.reference }}</b>
        @if (r.title) { <span class="ttl">{{ r.title }}</span> }
        @if (!locked()) { <button type="button" (click)="record.set(null)" [attr.aria-label]="('common.delete' | t) + ' ' + r.reference"><lawms-icon name="x" [size]="12" /></button> }</span>
    } @else if (kinds.length) {
      <div class="row">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="kind">
          <mat-label>{{ 'documents.fields.linkKind' | t }}</mat-label>
          <mat-select [ngModel]="kind()" (ngModelChange)="setKind($event)" [attr.data-testid]="testId() + '-kind'">
            @for (k of kinds; track k) { <mat-option [value]="k">{{ 'documents.linkKind.' + k | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="find">
          <mat-label>{{ 'documents.fields.linkSearch' | t }}@if (optional()) { ({{ 'common.optional' | t }})}</mat-label>
          <input matInput [ngModel]="query()" (ngModelChange)="onInput($event)" [matAutocomplete]="ac" autocomplete="off" [attr.data-testid]="testId()" />
          <mat-autocomplete #ac="matAutocomplete" (optionSelected)="pick($event.option.value)">
            @for (o of options(); track o.id) { <mat-option [value]="o" [attr.data-testid]="testId() + '-option'"><b class="ltr">{{ o.reference }}</b> · {{ o.title }}</mat-option> }
          </mat-autocomplete>
          @if (unpicked()) { <mat-hint [attr.data-testid]="testId() + '-unpicked'">{{ 'documents.pickRecord' | t }}</mat-hint> }
        </mat-form-field>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .row { display: flex; gap: 10px; } .kind { flex: 0 0 150px; } .find { flex: 1; min-width: 0; }
    .lbl { font-size: 12.5px; color: var(--lawms-muted); }
    .lawms-chip { display: inline-flex; gap: 6px; align-items: center; width: fit-content; max-width: 100%; }
    .ttl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    button { border: 0; background: transparent; cursor: pointer; display: inline-flex; padding: 2px; color: inherit; }
    @media (max-width: 480px) { .row { flex-direction: column; } .kind { flex: none; } }
  `,
})
export class DocumentRecordPickerComponent {
  readonly record = model<DocumentRecordPick | null>(null);
  readonly optional = input(true);
  readonly locked = input(false);
  readonly testId = input('document-record');
  /** Text was typed but no record was picked: saving now would drop the link, and with it the record's level (as in letters, F10 RV6). */
  readonly unpicked = model(false);

  private readonly auth = inject(AuthStore);
  private readonly workItems = inject(WorkItemsApi);
  private readonly tasks = inject(TasksApi);
  private readonly reports = inject(ReportsApi);
  private readonly letters = inject(CorrespondenceApi);
  protected readonly icons = LINK_ICONS;
  protected readonly kinds = DOCUMENT_LINK_KINDS.filter((k) => this.auth.has(READ[k]));
  protected readonly kind = signal<DocumentLinkKind>(this.kinds[0] ?? 'work_item');
  protected readonly query = signal('');
  protected readonly options = signal<DocumentRecordPick[]>([]);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() { inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer)); }

  protected setKind(k: DocumentLinkKind): void {
    this.kind.set(k);
    this.options.set([]);
    this.onInput(this.query());
  }

  protected onInput(value: string | DocumentRecordPick): void {
    if (typeof value !== 'string') return;
    this.query.set(value);
    this.unpicked.set(value.trim() !== '');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const [q, kind] = [value.trim(), this.kind()];
      if (q.length < 2) { this.options.set([]); return; }
      const found = await firstValueFrom(this.find(kind, q)).catch(() => []);
      if (this.query().trim() === q && this.kind() === kind) this.options.set(found);
    }, 250);
  }

  protected pick(r: DocumentRecordPick): void {
    this.record.set(r);
    this.query.set('');
    this.unpicked.set(false);
    this.options.set([]);
  }

  private find(kind: DocumentLinkKind, q: string): Observable<DocumentRecordPick[]> {
    switch (kind) {
      case 'work_item':
        return this.workItems.list({ tab: 'active', q, ...PAGE }).pipe(map((r) => r.items.map((i) => ({ kind, id: i.id, reference: i.reference, title: i.title, level: i.confidentiality }))));
      case 'task': return this.findTasks(q);
      case 'report':
        return this.reports.list({ tab: 'all', q, ...PAGE }).pipe(map((r) => r.items.filter((i) => i.status !== 'cancelled' && !i.isArchived)
          .map((i) => ({ kind, id: i.id, reference: i.reference, title: i.title, level: i.effectiveLevel }))));
      case 'correspondence':
        return this.letters.list({ tab: 'all', q, ...PAGE }).pipe(map((r) => r.items.filter((i) => i.status !== 'cancelled' && !i.isArchived)
          .map((i) => ({ kind, id: i.id, reference: i.reference, title: i.subject, level: i.confidentiality }))));
    }
  }

  /** "All tasks" is a permission of its own; without it, the person's own tasks and those of their work items. */
  private findTasks(q: string): Observable<DocumentRecordPick[]> {
    const scopes: TaskScope[] = this.auth.has(P.tasks.readAll) ? ['all'] : ['mine', 'my_items', 'created'];
    return forkJoin(scopes.map((scope) => this.tasks.list({ scope, q, status: OPEN_TASKS, ...PAGE }))).pipe(map((pages) => {
      const byId = new Map(pages.flatMap((p) => p.items).filter((t) => OPEN_TASKS.includes(t.status) && !t.isArchived).map((t) => [t.id, t]));
      return [...byId.values()].slice(0, PAGE.pageSize)
        .map((t) => ({ kind: 'task' as const, id: t.id, reference: t.reference, title: t.title, level: t.confidentiality as Confidentiality }));
    }));
  }
}
