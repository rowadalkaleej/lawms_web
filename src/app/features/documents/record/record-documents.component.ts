import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { CHIPS } from '../../work-items/shared/chips';
import { AddDocumentComponent } from '../create/add-document.component';
import { DocumentLinkKind, DocumentListItem } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import { DocumentDetailComponent } from '../detail/document-detail.component';
import { DOCUMENT_CHIPS } from '../shared/document-chips';
import { addDocumentQuery } from '../shared/document-rules';

/** "Documents" on a work item, task, report or letter (06-frontend §2): those the person can open, and "Add document" when that is allowed. */
@Component({
  selector: 'lawms-record-documents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, ...CHIPS, ...DOCUMENT_CHIPS],
  template: `
    <ul class="list" data-testid="record-documents">
      @for (d of items(); track d.id) {
        <li data-testid="record-document"><a [href]="'/documents/' + d.reference" (click)="$event.preventDefault(); open(d.reference)" class="ttl">{{ d.title }}</a>
          <span class="ref ltr">{{ d.reference }}</span><span class="ref">{{ d.currentNumber === null ? ('documents.noCurrent' | t) : ('documents.versionN' | t: { n: d.currentNumber }) }}</span>
          <lawms-wi-level [level]="d.confidentiality" [quiet]="true" />
          @if (d.onHold) { <lawms-document-hold /> }
          <lawms-document-approval [current]="d.currentNumber" [approved]="d.approvedNumber" />
          @if (d.archived) { <span class="wi-chip"><lawms-icon name="archive" [size]="13" />{{ 'documents.archived' | t }}</span> }
          @if (kind() === 'work_item' && d.link?.kind && d.link?.kind !== 'work_item') { <lawms-document-link [link]="d.link" /> }</li>
      } @empty { @if (failed()) { <li class="ref" data-testid="record-documents-failed">{{ 'documents.record.failed' | t }}</li> } @else if (loaded()) { <li class="ref">{{ 'documents.record.empty' | t }}</li> } }
      @if (total() > items().length) { <li class="ref" data-testid="record-documents-more">{{ 'documents.record.more' | t: { n: items().length, total: total() } }}</li> }
    </ul>
    @if (canAdd()) { <button mat-button type="button" (click)="create()" data-testid="record-new-document"><lawms-icon name="plus" [size]="15" class="gap" />{{ 'documents.new' | t }}</button> }
  `,
  styles: `
    .list { list-style: none; margin: 0; padding: 0; }
    li { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 8px 0; border-bottom: 1px solid var(--lawms-line); font-size: 14px; } li:last-child { border-bottom: 0; }
    .ttl { flex: 1 1 200px; min-width: 0; color: var(--lawms-ink); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; } .ttl:hover { text-decoration: underline; }
    .ref { color: var(--lawms-muted); font-size: 13px; } .gap { margin-inline-end: 6px; }
  `,
})
export class RecordDocumentsComponent {
  readonly kind = input.required<DocumentLinkKind>();
  readonly recordId = input.required<string>();
  readonly reference = input.required<string>();
  readonly canAdd = input(false);
  readonly reloadKey = input(0);
  private readonly api = inject(DocumentsApi);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly viewport = inject(Viewport);
  protected readonly items = signal<DocumentListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    effect(() => { this.kind(); this.recordId(); this.reloadKey(); untracked(() => void this.load()); });
    inject(DocumentsStore).changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load());
  }

  protected open(reference: string): void {
    if (this.viewport.phone()) { void this.router.navigate(['/documents', reference]); return; }
    this.panel.open({ component: DocumentDetailComponent, inputs: { reference, inPanel: true }, title: 'documents.panelTitle', fullPageUrl: ['/documents', reference] });
  }

  protected create(): void {
    const from = addDocumentQuery(this.kind(), this.reference());
    if (this.viewport.phone()) { void this.router.navigate(['/documents/new'], { queryParams: from }); return; }
    this.panel.open({ component: AddDocumentComponent, inputs: { inPanel: true, ...from }, title: 'documents.create.title', fullPageUrl: ['/documents/new'], fullPageQuery: from });
  }

  private async load(): Promise<void> {
    const id = this.recordId();
    const list = await firstValueFrom(this.api.forRecord(this.kind(), id)).catch(() => null);
    if (id !== this.recordId()) return;
    this.failed.set(!list);
    this.items.set(list?.items ?? []);
    this.total.set(list?.total ?? 0);
    this.loaded.set(true);
  }
}
