import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { WorkItemsApi } from '../data/work-items.api';
import { DeletedRecordDetail, DeletedRecordItem, PagedResult } from '../data/work-item.models';
import { LevelChipComponent, PersonComponent } from '../shared/chips';
import { formatBytes } from '../shared/files';

/** One deleted record: what was kept (11 §4). Used in the side panel and as a full page. */
@Component({
  selector: 'lawms-deleted-record',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LevelChipComponent, PersonComponent],
  template: `
    @if (record(); as r) {
      <div class="rec" data-testid="deleted-record">
        <span class="ref ltr">{{ r.reference }}</span>
        <h3>{{ r.title || ('deleted.noTitle' | t) }}</h3>
        <div class="wi-chips"><lawms-wi-level [level]="r.confidentiality" /><span class="wi-chip">{{ 'deleted.kind.' + r.recordKind | t }}</span></div>
        <dl>
          <dt>{{ 'deleted.created' | t }}</dt><dd><lawms-wi-person [user]="r.createdBy" [size]="24" /> · {{ dt(r.createdAt) }}</dd>
          <dt>{{ 'deleted.archived' | t }}</dt><dd><lawms-wi-person [user]="r.archivedBy" [size]="24" /> · {{ dt(r.archivedAt) }}<div class="reason">{{ r.archiveReason }}</div></dd>
          <dt>{{ 'deleted.deleted' | t }}</dt><dd><lawms-wi-person [user]="r.deletedBy" [size]="24" /> · {{ dt(r.deletedAt) }}<div class="reason">{{ r.deleteReason }}</div></dd>
          <dt>{{ 'deleted.summary' | t }}</dt>
          <dd>@if (r.recordKind === 'document') { {{ 'deleted.documentCounts' | t: { versions: r.summary.attachments, size: size(r.summary.bytes), people: r.summary.people } }} } @else { {{ 'deleted.counts' | t: { people: r.summary.people, comments: r.summary.comments, updates: r.summary.updates, files: r.summary.attachments, size: size(r.summary.bytes) } }} }</dd>
          @if (r.summary.deletedWith; as parent) { <dt>{{ 'deleted.deletedWith' | t }}</dt><dd><span class="ltr">{{ parent }}</span></dd> }
          <dt>{{ 'deleted.files' | t }}</dt><dd>{{ r.filesPurgedAt ? ('deleted.purged' | t: { date: dt(r.filesPurgedAt) }) : ('deleted.purgePending' | t) }}</dd>
        </dl>
      </div>
    } @else if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
  `,
  styles: `
    .ref { color: var(--lawms-muted); font-size: 13px; }
    h3 { margin: 4px 0 8px; font-size: 20px; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 10px 16px; margin: 16px 0 0; font-size: 14px; }
    dt { color: var(--lawms-muted); }
    dd { margin: 0; }
    .reason { color: var(--lawms-muted); font-size: 13px; margin-top: 2px; overflow-wrap: anywhere; }
  `,
})
export class DeletedRecordComponent {
  readonly id = input.required<string>();
  readonly inPanel = input(false);
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly record = signal<DeletedRecordDetail | null>(null);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => firstValueFrom(this.api.deletedRecord(id)).then((r) => this.record.set(r)).catch((e) => this.error.set(errorMessage(this.language, e))));
    });
  }

  protected dt(v: string | null): string { return formatDateTime(v, this.language.lang()); }
  protected size(b: number): string { return formatBytes(b, this.language.lang()); }
}

/** "Deleted records" (11 §7): what was deleted, by whom and why. Holders of work_items.delete or audit.read. */
@Component({
  selector: 'lawms-deleted-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatPaginatorModule, TranslatePipe, IconComponent, LevelChipComponent, PersonComponent],
  template: `
    <div class="lawms-page-head"><div><h1>{{ 'deleted.title' | t }}</h1><p>{{ 'deleted.subtitle' | t }}</p></div></div>
    <section class="lawms-card card">
      <div class="toolbar">
        <label class="search"><lawms-icon name="search" [size]="18" /><span class="visually-hidden">{{ 'common.search' | t }}</span>
          <input type="search" [placeholder]="'deleted.search' | t" [ngModel]="q()" (ngModelChange)="onSearch($event)" data-testid="deleted-search" /></label>
      </div>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <div class="scroll">
        <table>
          <thead><tr><th scope="col">{{ 'workItems.fields.reference' | t }}</th><th scope="col">{{ 'workItems.fields.title' | t }}</th><th scope="col">{{ 'deleted.deletedBy' | t }}</th>
            <th scope="col">{{ 'deleted.deletedAt' | t }}</th><th scope="col">{{ 'workItems.fields.reason' | t }}</th></tr></thead>
          <tbody>
            @for (r of result()?.items ?? []; track r.id) {
              <tr data-testid="deleted-row" [class.selected]="panel.isOpen('id', r.id)">
                <td class="ltr ref"><button type="button" class="lnk" (click)="open(r)">{{ r.reference }}</button></td>
                <td><span class="t">{{ r.title || ('deleted.noTitle' | t) }}</span> <lawms-wi-level [level]="r.confidentiality" [quiet]="true" /></td>
                <td><lawms-wi-person [user]="r.deletedBy" [size]="26" /></td>
                <td class="muted nowrap">{{ dt(r.deletedAt) }}</td>
                <td class="muted reason">{{ r.deleteReason }}</td>
              </tr>
            } @empty { @if (!loading()) { <tr><td colspan="5" class="empty">{{ 'deleted.empty' | t }}</td></tr> } }
          </tbody>
        </table>
      </div>
      <mat-paginator [length]="result()?.totalCount ?? 0" [pageIndex]="page() - 1" [pageSize]="25" [hidePageSize]="true" (page)="onPage($event)" />
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 18px; }
    .card { padding: 12px 20px; }
    .toolbar { display: flex; gap: 8px; padding: 6px 0 12px; }
    .search { flex: 1; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; border: 1px solid #c9d3e3; border-radius: 14px; color: var(--lawms-muted); }
    .search input { flex: 1; border: 0; outline: 0; font: inherit; background: transparent; color: var(--lawms-ink); }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th { text-align: start; font-weight: 500; font-size: 13px; color: var(--lawms-muted); padding: 10px; border-bottom: 1px solid var(--lawms-line); }
    td { padding: 10px; border-bottom: 1px solid var(--lawms-line); }
    tr.selected td { background: #f6f9fe; }
    .lnk { all: unset; cursor: pointer; color: var(--lawms-navy); text-decoration: underline; }
    .lnk:focus-visible { outline: 3px solid var(--lawms-sky); }
    .muted { color: var(--lawms-muted); } .nowrap { white-space: nowrap; } .reason { max-width: 320px; overflow-wrap: anywhere; }
    .empty { text-align: center; color: var(--lawms-muted); padding: 32px; }
  `,
})
export class DeletedRecordsComponent {
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly panel = inject(SidePanel);
  protected readonly q = signal('');
  protected readonly page = signal(1);
  protected readonly result = signal<PagedResult<DeletedRecordItem> | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.load();
  }

  protected dt(v: string): string { return formatDateTime(v, this.language.lang()); }

  protected onSearch(v: string): void {
    this.q.set(v);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.page.set(1); void this.load(); }, 300);
  }

  protected onPage(e: PageEvent): void { this.page.set(e.pageIndex + 1); void this.load(); }

  protected open(r: DeletedRecordItem): void {
    this.panel.open({ component: DeletedRecordComponent, inputs: { id: r.id, inPanel: true }, title: 'deleted.panelTitle', fullPageUrl: ['/admin/deleted-records', r.id] });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.result.set(await firstValueFrom(this.api.deletedRecords({ q: this.q().trim() || undefined, page: this.page(), pageSize: 25 })));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}

/** Full page of one deleted record (the panel's "open as full page"). */
@Component({
  selector: 'lawms-deleted-record-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent, DeletedRecordComponent],
  template: `
    <a class="back" routerLink="/admin/deleted-records"><lawms-icon name="arrow" [size]="15" class="flip" />{{ 'deleted.title' | t }}</a>
    <section class="lawms-card card"><lawms-deleted-record [id]="id()" /></section>
  `,
  styles: `:host { display: flex; flex-direction: column; gap: 12px; } .card { padding: 20px; } .back { display: inline-flex; gap: 6px; align-items: center; font-size: 14px; }
    .flip { transform: scaleX(-1); } :host-context([dir='ltr']) .flip { transform: none; }`,
})
export class DeletedRecordPageComponent {
  readonly id = input.required<string>();
}
