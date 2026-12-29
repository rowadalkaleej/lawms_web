import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { LetterItemPick, LetterItemPickerComponent } from '../../correspondence/shared/item-picker.component';
import { CHIPS } from '../../work-items/shared/chips';
import { AddDocumentComponent } from '../create/add-document.component';
import {
  DOCUMENT_LINKED_TO, DOCUMENT_SORTS, DOCUMENT_TABS, DocumentCounts, DocumentListItem, DocumentQuery, DocumentTab, PagedResult,
} from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import { DocumentDetailComponent } from '../detail/document-detail.component';
import { DOCUMENT_CHIPS } from '../shared/document-chips';
import { documentFilterCount, documentParamsFromQuery, documentQueryFromParams } from './document-query';

/**
 * Documents list, in the style of the correspondence list (Q18): tabs All / Added by me with counts, the category first, other filters and
 * search. A document opens in the side panel; phones show cards and open the full page. A file dropped on the list opens the add form.
 */
@Component({
  selector: 'lawms-documents-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, FormsModule, MatButtonModule, MatFormFieldModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent,
    LetterItemPickerComponent, ...CHIPS, ...DOCUMENT_CHIPS,
  ],
  templateUrl: './documents-list.component.html',
  styleUrl: './documents-list.component.scss',
})
export class DocumentsListComponent {
  private readonly api = inject(DocumentsApi);
  protected readonly store = inject(DocumentsStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthStore);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly TABS = DOCUMENT_TABS;
  protected readonly LINKED_TO = DOCUMENT_LINKED_TO;
  protected readonly SORTS = DOCUMENT_SORTS;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly query = computed(() => documentQueryFromParams(this.params()));
  protected readonly filters = computed(() => documentFilterCount(this.query()));
  protected readonly narrowed = computed(() => { const q = this.query(); return !!(this.filters() || q.q || q.categoryId); });
  protected readonly result = signal<PagedResult<DocumentListItem> | null>(null);
  protected readonly counts = signal<DocumentCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly over = signal(false);
  /** From the person's own permissions: `meta` stays in memory when someone else signs in on the same tab. */
  protected readonly canCreate = computed(() => this.auth.hasAll([P.documents.read, P.documents.create]));
  protected readonly canReadItems = this.auth.has(P.workItems.read);
  private readonly pickedItem = signal<LetterItemPick | null>(null);
  /** The picked work item; after a reload its reference comes from a result that is linked to it directly. */
  protected readonly workItem = computed<LetterItemPick | null>(() => {
    const id = this.query().workItemId;
    if (!id) return null;
    const picked = this.pickedItem();
    if (picked?.id === id) return picked;
    const link = this.result()?.items.find((d) => d.link?.id === id)?.link;
    return { id, reference: link?.reference ?? '…', title: link?.title ?? null };
  });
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
    fromEvent(window, 'focus').pipe(takeUntilDestroyed()).subscribe(() => void this.load(this.query()));
  }

  protected count(t: DocumentTab): number | null { return this.counts()?.[t] ?? null; }
  protected date(d: string): string { return formatDate(d, this.language.lang()); }
  protected version(d: DocumentListItem): string {
    return d.currentNumber === null ? this.language.t('documents.noCurrent') : this.language.t('documents.versionN', { n: d.currentNumber });
  }
  protected setTab(tab: DocumentTab): void { this.navigate({ ...this.query(), tab, page: 1 }); }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }
  protected setFilter<K extends keyof DocumentQuery>(key: K, value: DocumentQuery[K]): void { this.navigate({ ...this.query(), [key]: value, page: 1 }); }
  protected onWorkItem(i: LetterItemPick | null): void { this.pickedItem.set(i); this.setFilter('workItemId', i?.id); }
  protected clearFilters(): void { const { tab, categoryId, q, sort, pageSize } = this.query(); this.navigate({ tab, categoryId, q, sort, page: 1, pageSize }); }
  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }

  protected openFromLink(e: MouseEvent, d: DocumentListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (this.viewport.phone()) { void this.router.navigate(['/documents', d.reference]); return; }
    this.panel.open({
      component: DocumentDetailComponent, inputs: { reference: d.reference, inPanel: true }, title: 'documents.panelTitle', fullPageUrl: ['/documents', d.reference],
    });
  }
  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }

  /** Desktop and tablets: the form in the side panel; phones: its own page. */
  protected create(dropped: File | null = null): void {
    if (this.viewport.phone()) { void this.router.navigate(['/documents/new']); return; }
    this.panel.open({ component: AddDocumentComponent, inputs: { inPanel: true, dropped }, title: 'documents.create.title', fullPageUrl: ['/documents/new'] });
  }

  // ── a file dropped on the list ──
  protected onDragOver(e: DragEvent): void {
    if (!this.canCreate() || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    this.over.set(true);
  }
  protected onDrop(e: DragEvent): void {
    if (!this.canCreate()) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    this.over.set(false);
    if (!files.length) return;
    e.preventDefault();
    if (files.length > 1) this.snack.open(this.language.t('documents.file.oneOnly'), undefined, { duration: 6000 });
    else this.create(files[0]);
  }

  private navigate(q: DocumentQuery): void { void this.router.navigate([], { relativeTo: this.route, queryParams: documentParamsFromQuery(q) }); }

  private async load(q: DocumentQuery): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    firstValueFrom(this.api.counts()).then((c) => id === this.requestId && this.counts.set(c)).catch(() => undefined);
    try {
      const r = await firstValueFrom(this.api.list(q));
      if (id === this.requestId) this.result.set(r);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
