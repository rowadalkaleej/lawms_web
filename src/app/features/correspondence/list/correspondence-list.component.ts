import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { firstValueFrom, fromEvent } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { CHIPS } from '../../work-items/shared/chips';
import { CorrespondenceApi } from '../data/correspondence.api';
import {
  LETTER_SORTS, LETTER_STATUSES, LETTER_TABS, LETTER_TYPES, LetterCounts, LetterListItem, LetterQuery, LetterTab, PagedResult, PersonOption,
} from '../data/correspondence.models';
import { CorrespondenceStore } from '../data/correspondence.store';
import { LetterDetailComponent } from '../detail/letter-detail.component';
import { RegisterLetterComponent } from '../create/register-letter.component';
import { LetterItemPick, LetterItemPickerComponent } from '../shared/item-picker.component';
import { LETTER_CHIPS } from '../shared/letter-chips';
import { letterFilterCount, letterParamsFromQuery, letterQueryFromParams } from './letter-query';

/**
 * Correspondence list, in the style of the report list (Q23): tabs Mine / Needs our reply / All with counts, type
 * buttons, filters and search. A letter opens in the side panel; phones show cards and open the full page.
 */
@Component({
  selector: 'lawms-correspondence-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatButtonModule, MatFormFieldModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent, PersonPickerComponent,
    LetterItemPickerComponent, ...CHIPS, ...LETTER_CHIPS,
  ],
  templateUrl: './correspondence-list.component.html',
  styleUrl: './correspondence-list.component.scss',
})
export class CorrespondenceListComponent {
  private readonly api = inject(CorrespondenceApi);
  protected readonly store = inject(CorrespondenceStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly panel = inject(SidePanel);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);
  protected readonly TABS = LETTER_TABS;
  protected readonly TYPES = LETTER_TYPES;
  protected readonly STATUSES = LETTER_STATUSES;
  protected readonly SORTS = LETTER_SORTS;

  private readonly params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly query = computed(() => letterQueryFromParams(this.params()));
  protected readonly filters = computed(() => letterFilterCount(this.query()));
  protected readonly result = signal<PagedResult<LetterListItem> | null>(null);
  protected readonly counts = signal<LetterCounts | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchText = signal('');
  protected readonly showFilters = signal(false);
  protected readonly canCreate = computed(() => this.store.meta()?.canCreate ?? false);
  private readonly pickedPerson = signal<PersonOption | null>(null);
  private readonly pickedItem = signal<LetterItemPick | null>(null);

  /** The picked person; after a reload the name comes from the results, which all have this responsible person. */
  protected readonly responsible = computed<PersonOption[]>(() => {
    const id = this.query().responsibleId;
    if (!id) return [];
    const picked = this.pickedPerson();
    if (picked?.user.id === id) return [picked];
    const user = this.result()?.items.find((l) => l.responsible?.id === id)?.responsible;
    return user ? [{ user, jobTitleEn: null, jobTitleAr: null, isAvailable: true }] : [];
  });
  protected readonly workItem = computed<LetterItemPick | null>(() => {
    const id = this.query().workItemId;
    if (!id) return null;
    const picked = this.pickedItem();
    if (picked?.id === id) return picked;
    const reference = this.result()?.items.find((l) => l.workItemReference)?.workItemReference;
    return reference ? { id, reference, title: null } : null;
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

  protected count(t: LetterTab): number | null { return this.counts()?.[t] ?? null; }
  protected date(d: string): string { return formatDate(`${d}T00:00:00`, this.language.lang()); }
  protected setTab(tab: LetterTab): void { this.navigate({ ...this.query(), tab, page: 1 }); }
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.navigate({ ...this.query(), q: value.trim() || undefined, page: 1 }), 300);
  }
  protected setFilter<K extends keyof LetterQuery>(key: K, value: LetterQuery[K]): void { this.navigate({ ...this.query(), [key]: value, page: 1 }); }
  protected onResponsible(list: PersonOption[]): void { this.pickedPerson.set(list[0] ?? null); this.setFilter('responsibleId', list[0]?.user.id); }
  protected onWorkItem(i: LetterItemPick | null): void { this.pickedItem.set(i); this.setFilter('workItemId', i?.id); }
  protected clearFilters(): void { const { tab, type, q, sort, pageSize } = this.query(); this.navigate({ tab, type, q, sort, page: 1, pageSize }); }
  protected onPage(e: PageEvent): void { this.navigate({ ...this.query(), page: e.pageIndex + 1, pageSize: e.pageSize }); }

  protected openFromLink(e: MouseEvent, l: LetterListItem): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (this.viewport.phone()) { void this.router.navigate(['/correspondence', l.reference]); return; }
    this.panel.open({
      component: LetterDetailComponent, inputs: { reference: l.reference, inPanel: true }, title: 'correspondence.panelTitle',
      fullPageUrl: ['/correspondence', l.reference],
    });
  }
  protected isOpen(reference: string): boolean { return this.panel.isOpen('reference', reference); }

  /** Desktop and tablets: the form in the side panel; phones: its own page. */
  protected create(): void {
    if (this.viewport.phone()) { void this.router.navigate(['/correspondence/new']); return; }
    this.panel.open({ component: RegisterLetterComponent, inputs: { inPanel: true }, title: 'correspondence.create.title', fullPageUrl: ['/correspondence/new'] });
  }

  private navigate(q: LetterQuery): void { void this.router.navigate([], { relativeTo: this.route, queryParams: letterParamsFromQuery(q) }); }

  private async load(q: LetterQuery): Promise<void> {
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
