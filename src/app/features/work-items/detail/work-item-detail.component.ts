import { groupActions } from './action-groups';
import { ChangeDetectionStrategy, Component, DestroyRef, Type, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate, formatRelative } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { UserReference } from '../../admin/admin.models';
import { StatusAction, WorkItemsApi } from '../data/work-items.api';
import { WorkItemsStore } from '../data/work-items.store';
import { UpdateItem, WorkItemAction, WorkItemDetail, WorkItemPerson } from '../data/work-item.models';
import { AccessPanelComponent } from '../dialogs/access-panel.component';
import { CloseDialogComponent, CloseDialogData } from '../dialogs/close.dialog';
import { DeleteDialogComponent, DeleteDialogData } from '../dialogs/delete.dialog';
import { EditDialogComponent } from '../dialogs/edit.dialog';
import { PostUpdateDialogComponent } from '../dialogs/post-update.dialog';
import { ReasonDialogComponent, ReasonDialogData } from '../dialogs/reason.dialog';
import { TransferDialogComponent } from '../dialogs/transfer.dialog';
import { CHIPS, personName } from '../shared/chips';
import { ActivityComponent } from './sections/activity.component';
import { AttachmentsComponent } from './sections/attachments.component';
import { CommentsComponent } from './sections/comments.component';
import { UpdatesComponent } from './sections/updates.component';
import { WorkItemTasksComponent } from '../../tasks/work-item/work-item-tasks.component';
import { RecordReportsComponent } from '../../reports/record/record-reports.component';
import { RecordLettersComponent } from '../../correspondence/record/record-letters.component';
import { RecordDocumentsComponent } from '../../documents/record/record-documents.component';
import { DelegationBannerComponent, RouteButtonComponent } from '../../inbox/record/record-routing.component';
import { RoutingHistoryComponent } from '../../inbox/record/routing-history.component';

export type DetailTab = 'summary' | 'tasks' | 'reports' | 'correspondence' | 'updates' | 'comments' | 'files' | 'documents' | 'people' | 'routings' | 'history';
const DETAIL_TABS: readonly DetailTab[] = ['summary', 'tasks', 'reports', 'correspondence', 'updates', 'comments', 'files', 'documents', 'people', 'routings', 'history'];

interface ActionButton { action: WorkItemAction; label: string; icon: IconName; }

/** Which action is the big button; the rest go next to it or in "More" (design rows 2 B and 3 A). */
const ICON: Partial<Record<WorkItemAction, IconName>> = {
  approve_closure: 'check', close: 'check', start: 'play', resume: 'play', reopen: 'undo', unarchive: 'undo', post_update: 'send',
  edit: 'edit', hold: 'pause', manage_people: 'users', change_confidentiality: 'lock', transfer: 'transfer', request_update: 'bell',
  withdraw_closure: 'undo', cancel: 'ban', archive: 'archive', delete: 'trash',
};

/**
 * One work item: in the side panel as sections (design row 2 B, owner and creator on top) and as a full page
 * with tabs (row 3 A). Buttons come from the server's `allowedActions`; the UI never guesses the rules.
 */
@Component({
  selector: 'lawms-work-item-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, MatButtonModule, MatMenuModule, MatTooltipModule, RouterLink, TranslatePipe, IconComponent, AvatarComponent, ...CHIPS,
    UpdatesComponent, CommentsComponent, ActivityComponent, AttachmentsComponent, WorkItemTasksComponent, RecordReportsComponent, RecordLettersComponent, RecordDocumentsComponent,
    RouteButtonComponent, DelegationBannerComponent, RoutingHistoryComponent,
  ],
  templateUrl: './work-item-detail.component.html',
  styleUrl: './work-item-detail.component.scss',
})
export class WorkItemDetailComponent {
  /** Route param (full page) or panel input. */
  readonly reference = input.required<string>();
  readonly inPanel = input(false);
  protected readonly canRoute = inject(AuthStore).has(P.inbox.read);

  private readonly api = inject(WorkItemsApi);
  private readonly store = inject(WorkItemsStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  private readonly auth = inject(AuthStore);
  protected readonly language = inject(LanguageService);

  protected readonly item = signal<WorkItemDetail | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly tab = signal<DetailTab>('summary');
  protected readonly TABS = DETAIL_TABS.filter((t) => (t !== 'tasks' || this.auth.has(P.tasks.read)) && (t !== 'reports' || this.auth.has(P.reports.read)) &&
    (t !== 'correspondence' || this.auth.has(P.correspondence.read)) && (t !== 'documents' || this.auth.has(P.documents.read)) && (t !== 'routings' || this.auth.has(P.inbox.read)));
  protected readonly canReadTasks = this.auth.has(P.tasks.read);
  protected readonly canReadReports = this.auth.has(P.reports.read);
  /** Feature 09: the API offers `add_report` on an editable item to people who may create reports. */
  protected readonly canAddReport = computed(() => this.allowed().has('add_report'));
  /** Feature 10: the API offers `add_correspondence` on an open item to people who may register letters. */
  protected readonly canReadLetters = this.auth.has(P.correspondence.read);
  protected readonly canAddLetter = computed(() => this.allowed().has('add_correspondence'));
  /** Feature 11: the API offers `add_document` on an open record to people who may add documents. */
  protected readonly canReadDocuments = this.auth.has(P.documents.read);
  protected readonly canAddDocument = computed(() => this.allowed().has('add_document'));
  protected readonly documentRecord = computed(() => { const i = this.item(); return i && this.canAddDocument() ? { kind: 'work_item' as const, reference: i.reference } : null; });
  protected readonly reportItem = computed(() => { const i = this.item(); return i ? { id: i.id, reference: i.reference, title: i.title, level: i.confidentiality } : null; });
  /** "Task for this item": the item is open and not archived, and the person may create tasks. */
  protected readonly canAddTask = computed(() => {
    const i = this.item();
    return !!i && !i.archive && !['closed', 'cancelled'].includes(i.status) && this.auth.has(P.tasks.create);
  });
  protected readonly taskItem = computed(() => { const i = this.item(); return i ? { id: i.id, reference: i.reference, title: i.title } : null; });
  protected readonly reloadKey = signal(0);
  protected readonly latest = signal<UpdateItem | null>(null);
  protected readonly counts = signal<{ updates: number; comments: number; files: number; bytes: number }>({ updates: 0, comments: 0, files: 0, bytes: 0 });
  private etag: string | null = null;

  protected readonly allowed = computed(() => new Set(this.item()?.allowedActions ?? []));
  private readonly groups = computed(() => groupActions(this.allowed()));
  protected readonly primary = computed<ActionButton | null>(() => { const a = this.groups().primary; return a ? this.button(a) : null; });
  protected readonly secondary = computed(() => this.groups().secondary.map((a) => this.button(a)));
  protected readonly more = computed(() => this.groups().more.map((a) => this.button(a)));
  protected readonly owner = computed(() => this.item()?.owner ?? null);
  protected readonly people = computed(() => this.item()?.people ?? []);
  protected readonly knownPeople = computed<UserReference[]>(() => {
    const i = this.item();
    return i ? [i.owner, i.createdBy, ...i.people.map((p) => p.user), ...(i.closureRequest ? [i.closureRequest.approver] : [])] : [];
  });
  protected readonly canDeleteNow = computed(() => {
    const a = this.item()?.archive;
    return !!a && this.allowed().has('delete') && new Date(`${a.deleteAvailableFrom}T00:00:00`).getTime() <= Date.now();
  });
  protected readonly isApprover = computed(() => this.allowed().has('approve_closure'));

  constructor() {
    const destroy = inject(DestroyRef);
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const ref = this.reference();
      untracked(() => {
        this.etag = null;
        this.item.set(null);
        void this.load();
        if (this.inPanel()) this.notifications.readFor(`/work-items/${ref}`);
      });
    });
    effect(() => {
      const i = this.item();
      if (!this.inPanel() && i) untracked(() => this.crumb.extra.set(i.reference));
    });
    const tab = this.route.snapshot.queryParamMap.get('tab') as DetailTab | null;
    if (tab && DETAIL_TABS.includes(tab)) this.tab.set(tab);
    // A tab change is a navigation (query string), which clears the page crumb: put the reference back.
    const sub = this.router.events.subscribe((e) => {
      const i = this.item();
      if (e instanceof NavigationEnd && !this.inPanel() && i) this.crumb.extra.set(i.reference);
    });
    destroy.onDestroy(() => { sub.unsubscribe(); if (!this.inPanel()) this.crumb.extra.set(''); });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  protected date(d: string | null | undefined): string { return d ? formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang()) : ''; }
  protected when(d: string | null | undefined): string { return d ? formatRelative(d, this.language.lang()) : ''; }
  /** Position on the lifecycle stepper: open → in progress → in review → closed (hold stays where it was). */
  protected stepIndex(status: string): number {
    return status === 'closed' ? 4 : status === 'in_review' ? 2 : status === 'in_progress' || status === 'on_hold' ? 1 : status === 'cancelled' ? -1 : 0;
  }
  protected personRole(p: WorkItemPerson): string { return this.language.t(`workItems.role.${p.role}`); }

  protected setTab(t: DetailTab): void {
    this.tab.set(t);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'summary' ? null : t }, replaceUrl: true });
  }

  /** Link to a tab of the full page (from the panel's "show all"). */
  protected full(): unknown[] { return ['/work-items', this.reference()]; }
  protected fullQuery(tab: DetailTab): Record<string, string> | null { return tab === 'summary' ? null : { tab }; }

  async load(): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const res = await firstValueFrom(this.api.get(ref, this.etag));
      if (ref !== this.reference()) return;
      this.etag = res.headers.get('ETag');
      this.item.set(res.body);
      this.notFound.set(false);
      void this.loadExtras();
    } catch (e) {
      if (e instanceof ApiError && e.status === 304) return;
      if ((e as { status?: number }).status === 304) return;
      this.notFound.set(e instanceof ApiError && (e.status === 404 || e.status === 403));
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected async run(action: WorkItemAction): Promise<void> {
    const item = this.item();
    if (!item) return;
    switch (action) {
      case 'start': case 'resume': return this.simple(() => this.api.status(item.id, action, item.version));
      case 'hold': case 'cancel': case 'reopen': return this.reason(action, true, (r) => this.api.status(item.id, action as StatusAction, item.version, r));
      case 'close': void this.close(item); return;
      case 'approve_closure': return this.reason('approve_closure', false, (r) => this.api.decideClosure(item.id, 'approve', r));
      case 'reject_closure': return this.reason('reject_closure', true, (r) => this.api.decideClosure(item.id, 'reject', r));
      case 'withdraw_closure': return this.simple(() => this.api.withdrawClosure(item.id));
      case 'request_update': return this.reason('request_update', false, (r) => this.api.requestUpdate(item.id, r));
      case 'archive': return this.reason('archive', false, (r) => this.api.archive(item.id, r, item.version));
      case 'unarchive': return this.reason('unarchive', false, (r) => this.api.unarchive(item.id, r, item.version));
      case 'post_update': return this.postUpdate(item);
      case 'edit': return this.dialogThen(EditDialogComponent, item, '640px');
      case 'transfer': return this.dialogThen(TransferDialogComponent, item, '560px');
      case 'manage_people': case 'change_confidentiality': return this.openAccess(item);
      case 'delete': return this.delete(item);
      default: return;
    }
  }

  private button(action: WorkItemAction): ActionButton {
    return { action, label: `workItems.actions.${action}`, icon: ICON[action] ?? 'more' };
  }

  private async simple(call: () => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.afterChange();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  private reason(action: WorkItemAction, required: boolean, call: (reason: string | null) => Observable<unknown>): void {
    const data: ReasonDialogData = {
      title: `workItems.dialog.${action}.title`, confirm: `workItems.dialog.${action}.confirm`, body: `workItems.dialog.${action}.body`,
      label: action === 'approve_closure' || action === 'reject_closure' ? 'workItems.fields.note' : action === 'request_update' ? 'workItems.fields.message' : undefined,
      required, danger: action === 'cancel',
      run: (r) => firstValueFrom(call(r)),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' }).afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); });
  }

  private async close(item: WorkItemDetail): Promise<void> {
    // The settings decide whether closing needs approval; the detail page can be opened before the list loaded them.
    const meta = await this.store.ensureMeta().catch(() => this.store.meta());
    const needsApproval = meta?.closureApproval === 'one_stage' && !this.canCloseDirectly();
    const data: CloseDialogData = { item, needsApproval };
    this.dialog.open(CloseDialogComponent, { data, width: '600px' }).afterClosed().subscribe((r) => {
      if (!r) return;
      this.snack.open(this.language.t(r.status === 'closed' ? 'workItems.close.closed' : 'workItems.close.requested'), undefined, { duration: 5000 });
      void this.afterChange();
    });
  }

  private canCloseDirectly(): boolean {
    return this.auth.has(P.workItems.closeWithoutApproval);
  }

  private postUpdate(item: WorkItemDetail): void {
    if (!this.inPanel()) { this.setTab('updates'); return; }
    this.dialog.open(PostUpdateDialogComponent, { data: item.id, width: '560px' }).afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); });
  }

  private dialogThen<T>(component: Type<T>, item: WorkItemDetail, width: string): void {
    this.dialog.open(component, { data: item, width, maxWidth: '96vw' }).afterClosed().subscribe((r) => {
      if (!r) return;
      const warnings = (r as { warnings?: string[] }).warnings ?? [];
      if (warnings.length) this.snack.open(warnings.map((w) => this.language.t(`workItems.warnings.${w}`)).join(' '), undefined, { duration: 6000 });
      void this.afterChange();
    });
  }

  /** Confidentiality and people (row 6 B) in the side panel; back to the item afterwards. */
  private openAccess(item: WorkItemDetail): void {
    // done() and the panel's onClose both land here; on the page, panel.close() fires onClose again. Run once.
    let finished = false;
    const reopen = () => {
      if (finished) return;
      finished = true;
      if (this.inPanel()) {
        this.panel.open({ component: WorkItemDetailComponent, inputs: { reference: item.reference, inPanel: true }, title: 'workItems.detail.panelTitle', fullPageUrl: ['/work-items', item.reference] });
      } else {
        this.panel.close();
        void this.afterChange();
      }
      this.store.notifyChanged(item.reference);
    };
    this.panel.open({
      component: AccessPanelComponent, inputs: { item, done: reopen }, title: 'workItems.access.title', fullPageUrl: ['/work-items', item.reference], onClose: reopen,
    });
  }

  private delete(item: WorkItemDetail): void {
    const c = this.counts();
    const data: DeleteDialogData = {
      item, counts: { people: item.people.length, updates: c.updates, comments: c.comments, files: c.files, bytes: c.bytes },
    };
    this.dialog.open(DeleteDialogComponent, { data, width: '560px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.snack.open(this.language.t('workItems.delete.done', { reference: item.reference }), undefined, { duration: 6000 });
      this.store.notifyChanged(null);
      if (this.inPanel()) this.panel.close();
      else void this.router.navigate(['/work-items'], { queryParams: { tab: 'archived' } });
    });
  }

  private async afterChange(): Promise<void> {
    this.store.notifyChanged(this.reference());
    this.reloadKey.update((k) => k + 1);
    await this.load();
  }

  private fail(e: unknown): void {
    if (e instanceof ApiError && e.code === 'WorkItem.Concurrency') { this.stale.set(true); return; }
    this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
  }

  private async loadExtras(): Promise<void> {
    const item = this.item();
    if (!item) return;
    const [updates, comments, files] = await Promise.all([
      firstValueFrom(this.api.updates(item.id, 1, 1)).catch(() => null),
      firstValueFrom(this.api.comments(item.id, 1, 1)).catch(() => null),
      firstValueFrom(this.api.attachments(item.id)).catch(() => null),
    ]);
    this.latest.set(updates?.items[0] ?? null);
    this.counts.set({
      updates: updates?.totalCount ?? 0, comments: comments?.totalCount ?? 0,
      files: files?.limits.activeFiles ?? 0, bytes: files?.limits.usedBytes ?? 0,
    });
  }

  protected filesChanged(count: number): void {
    this.counts.update((c) => ({ ...c, files: count }));
    this.reloadKey.update((k) => k + 1);
  }

  protected updatePosted(): void {
    void this.afterChange();
  }
}

