import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { P } from '../../core/auth/permissions';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { formatDateTime } from '../../core/util/format';
import { SidePanel } from '../../layout/side-panel/side-panel.service';
import { AdminApi } from '../admin/admin.api';
import { PagedResult, UserReference } from '../admin/admin.models';
import { AuditApi } from './audit.api';
import { AUDIT_MODULES, AuditFilter, AuditLogItem, AuditScope, MAX_EXPORT_ROWS } from './audit.models';
import { defaultFilter, filterFromQuery, filterToQuery, rangeError } from './audit-filter';
import { AuditDetailComponent } from './audit-detail.component';

interface ActionOption { action: string; label: string; }

/**
 * Audit log (06-frontend §3.5). The same table serves three scopes: the whole log (/admin/audit), the people I
 * supervise (/audit/supervised) and My activity (embedded in My account).
 */
@Component({
  selector: 'lawms-audit-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MatAutocompleteModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatPaginatorModule, MatSelectModule, TranslatePipe, IconComponent, AvatarComponent],
  templateUrl: './audit-log.component.html',
  styleUrl: './audit-log.component.scss',
})
export class AuditLogComponent {
  /** From the route data (withComponentInputBinding), or set by the host when embedded. */
  readonly scope = input<AuditScope, AuditScope | undefined>('all', { transform: (v) => v ?? 'all' });
  /** Embedded in another page: no page heading, filters not kept in the URL. */
  readonly embedded = input<boolean, boolean | undefined>(false, { transform: (v) => !!v });

  private readonly api = inject(AuditApi);
  private readonly admin = inject(AdminApi);
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snack = inject(MatSnackBar);
  private readonly document = inject(DOCUMENT);
  protected readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;
  protected readonly modules = AUDIT_MODULES;
  protected readonly maxExport = MAX_EXPORT_ROWS;

  /** The filter being edited; `applied` is what the table shows. */
  protected readonly draft = signal<AuditFilter>(defaultFilter());
  protected readonly applied = signal<AuditFilter>(defaultFilter());
  protected readonly page = signal(1);
  protected readonly pageSize = signal(50);
  protected readonly result = signal<PagedResult<AuditLogItem> | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal('');
  protected readonly actions = signal<ActionOption[]>([]);
  protected readonly employees = signal<UserReference[]>([]);
  protected readonly personQuery = signal('');
  protected readonly personOptions = signal<UserReference[]>([]);
  protected readonly personName = signal('');
  private personTimer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  protected readonly draftRangeError = computed(() => rangeError(this.draft().from, this.draft().to));
  protected readonly canExport = computed(() => this.scope() === 'all' && this.store.has(P.audit.export));
  protected readonly canConfigure = computed(() => this.scope() === 'all' && this.store.has(P.audit.configure));
  protected readonly canPickPerson = computed(() => this.scope() === 'all' && this.store.has(P.users.read));
  protected readonly tooManyToExport = computed(() => (this.result()?.totalCount ?? 0) > MAX_EXPORT_ROWS);
  protected readonly heading = computed(() => (this.scope() === 'supervised' ? 'audit.supervisedTitle' : this.scope() === 'own' ? 'audit.ownTitle' : 'audit.title'));
  protected readonly subheading = computed(() => (this.scope() === 'supervised' ? 'audit.supervisedSubtitle' : 'audit.subtitle'));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.personTimer && clearTimeout(this.personTimer));
    // Inputs are bound before the first effect run.
    effect(() => {
      const scope = this.scope();
      const embedded = this.embedded();
      untracked(() => this.init(scope, embedded));
    });
  }

  private init(scope: AuditScope, embedded: boolean): void {
    const f = embedded ? defaultFilter() : filterFromQuery(this.route.snapshot.queryParams);
    if (scope !== 'all') delete f.userId;
    if (scope !== 'supervised') delete f.employeeId;
    this.draft.set({ ...f });
    this.applied.set({ ...f });
    void this.load();
    if (this.canConfigure()) {
      firstValueFrom(this.api.settings())
        .then((s) => this.actions.set(s.events.map((e) => ({ action: e.action, label: this.language.pick(e.labelAr, e.labelEn) }))))
        .catch(() => undefined);
    }
    if (scope === 'supervised') {
      firstValueFrom(this.api.supervisedEmployees()).then((e) => this.employees.set(e)).catch(() => undefined);
    }
    if (f.userId && this.canPickPerson()) {
      firstValueFrom(this.admin.user(f.userId)).then((u) => this.personName.set(this.language.pick(u.fullNameAr, u.fullNameEn))).catch(() => undefined);
    }
  }

  protected set<K extends keyof AuditFilter>(key: K, value: AuditFilter[K]): void {
    this.draft.update((f) => ({ ...f, [key]: value }));
  }

  protected apply(): void {
    if (this.draftRangeError()) return;
    this.applied.set({ ...this.draft() });
    this.page.set(1);
    this.syncUrl();
    void this.load();
  }

  protected reset(): void {
    const f = defaultFilter();
    this.draft.set(f);
    this.personName.set('');
    this.personQuery.set('');
    this.apply();
  }

  protected onPersonInput(value: string): void {
    this.personQuery.set(value);
    if (!value) { this.set('userId', undefined); this.personName.set(''); }
    if (this.personTimer) clearTimeout(this.personTimer);
    this.personTimer = setTimeout(async () => {
      if (value.trim().length < 2) { this.personOptions.set([]); return; }
      try {
        const r = await firstValueFrom(this.admin.users({ page: 1, pageSize: 8, search: value.trim() }));
        this.personOptions.set(r.items.map((u) => ({ id: u.id, fullNameEn: u.fullNameEn, fullNameAr: u.fullNameAr })));
      } catch {
        this.personOptions.set([]);
      }
    }, 250);
  }

  protected pickPerson(u: UserReference): void {
    this.set('userId', u.id);
    this.personName.set(this.name(u));
    this.personQuery.set(this.name(u));
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.pageSize.set(e.pageSize);
    void this.load();
  }

  protected name(u: { fullNameAr: string; fullNameEn: string }): string { return this.language.pick(u.fullNameAr, u.fullNameEn); }
  protected actor(i: AuditLogItem): string {
    if (!i.user) return this.language.t('audit.system');
    return this.language.pick(i.user.nameAr, i.user.nameEn) || i.user.email || '';
  }
  protected actionLabel(i: AuditLogItem): string { return this.language.pick(i.actionLabelAr, i.actionLabelEn); }
  protected moduleLabel(m: string | null): string { return m ? this.language.t(`audit.modules.${m}`) : '–'; }
  protected time(v: string): string { return formatDateTime(v, this.language.lang()); }

  protected openFromLink(e: MouseEvent, id: string): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(id);
  }

  protected open(id: string): void {
    this.panel.open({ component: AuditDetailComponent, inputs: { id, inPanel: true }, title: 'audit.detail.panelTitle', fullPageUrl: ['/audit/entries', id] });
  }

  protected async exportCsv(): Promise<void> {
    if (this.tooManyToExport()) return;
    this.exporting.set(true);
    try {
      const res = await firstValueFrom(this.api.export(this.applied()));
      const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'audit.csv';
      const url = URL.createObjectURL(res.body!);
      const a = this.document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.exporting.set(false);
    }
  }

  private syncUrl(): void {
    if (this.embedded()) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: filterToQuery(this.applied()), replaceUrl: true });
  }

  private async load(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(this.api.search(this.scope(), this.applied(), this.page(), this.pageSize()));
      if (id !== this.requestId) return;
      this.result.set(r);
      // Without the settings (audit.configure), offer the actions seen so far.
      if (!this.canConfigure()) {
        const known = new Map(this.actions().map((a) => [a.action, a]));
        for (const i of r.items) if (!known.has(i.action)) known.set(i.action, { action: i.action, label: this.actionLabel(i) });
        this.actions.set([...known.values()].sort((a, b) => a.label.localeCompare(b.label)));
      }
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }
}
