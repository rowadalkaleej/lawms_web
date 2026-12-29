import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Type, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsStore } from '../../../core/notifications/notifications.store';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate, formatDateTime } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { UserReference } from '../../admin/admin.models';
import { ConfirmDialogComponent } from '../../admin/shared/confirm-dialog.component';
import { MarkdownEditorComponent, MarkdownViewComponent } from '../../tasks/shared/markdown-editor.component';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { AttachmentsComponent } from '../../work-items/detail/sections/attachments.component';
import { CommentsComponent } from '../../work-items/detail/sections/comments.component';
import { CHIPS, personName } from '../../work-items/shared/chips';
import {
  ApprovalHistoryItem, Recommendation, ReportAction, ReportDetail, ReportSection, ReportSnapshot, ReportVersionItem,
} from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';
import {
  PersonMode, ReportDecideComponent, ReportDeleteDialogComponent, ReportEditDialogComponent, ReportFollowUpDialogComponent, ReportIssueDialogComponent,
  ReportLevelDialogComponent, ReportPersonDialogComponent, ReportSubmitDialogComponent,
} from '../dialogs/report-dialogs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { RecordDocumentsComponent } from '../../documents/record/record-documents.component';
import { REPORT_CHIPS } from '../shared/report-chips';

/** One big button, in this order of preference; the rest sit next to it or in "More". `decide` has its own bar. */
const PRIMARY: readonly ReportAction[] = ['submit', 'finalise', 'issue', 'revise'];
const SECONDARY: readonly ReportAction[] = ['edit', 'recall', 'distribute', 'print'];
const MORE: readonly ReportAction[] = [
  'manage_people', 'change_author', 'change_confidentiality', 'change_approver', 'discard_revision', 'cancel', 'archive', 'unarchive', 'delete',
];
const ICON: Partial<Record<ReportAction, IconName>> = {
  submit: 'send', finalise: 'check', issue: 'stamp', revise: 'edit', edit: 'edit', recall: 'undo', distribute: 'send', print: 'print',
  manage_people: 'users', change_author: 'user', change_confidentiality: 'lock', change_approver: 'transfer', discard_revision: 'undo',
  cancel: 'ban', archive: 'archive', unarchive: 'undo', delete: 'trash',
};
const HISTORY_SHORT = 6;
const AUTOSAVE_MS = 1500;

/** Local state of one section editor: the text, the section version it is based on, and where saving stands. */
export interface SectionState { body: string; version: number; state: 'saved' | 'dirty' | 'saving' | 'conflict' | 'error'; savedAt: string | null; }

/**
 * One report. Side panel (design row 2 A): header, step bar, the document and the actions. Full page (row 3 A,
 * with the owner's ask "add history"): the document in the centre, details, files and versions on the side, the
 * approval history under the document. A draft the viewer can edit shows one card per section with a Markdown
 * editor that saves itself (row 4 A). Recommendations with their follow-up tasks are a table (row 7 B). Approve
 * and return open a dialog (row 6 A); on phones a decision bar sits at the bottom (row 10 B) and opens a sheet
 * (row 10 C). With `versionNumber` the page shows that frozen version read-only.
 */
@Component({
  selector: 'lawms-report-detail',
  host: { '[class.in-panel]': 'inPanel()', '[class.phone]': 'viewport.phone()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, FormsModule, CdkDropList, CdkDrag, CdkDragHandle, MatButtonModule, MatMenuModule, RouterLink, TranslatePipe, IconComponent,
    ...CHIPS, ...REPORT_CHIPS, MarkdownViewComponent, MarkdownEditorComponent, CommentsComponent, AttachmentsComponent, RecordDocumentsComponent,
  ],
  templateUrl: './report-detail.component.html',
  styleUrls: ['./report-detail.component.scss', './report-detail.editors.scss'],
})
export class ReportDetailComponent {
  readonly reference = input.required<string>();
  readonly inPanel = input(false);
  /** Route /reports/:reference/versions/:n: read that version only. */
  readonly n = input<string | number | null>(null);

  protected readonly api = inject(ReportsApi);
  protected readonly store = inject(ReportsStore);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly snack = inject(MatSnackBar);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);

  protected readonly report = signal<ReportDetail | null>(null);
  protected readonly history = signal<ApprovalHistoryItem[]>([]);
  protected readonly versions = signal<ReportVersionItem[]>([]);
  protected readonly snapshot = signal<{ item: ReportVersionItem; snap: ReportSnapshot } | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly reloadKey = signal(0);
  protected readonly allHistory = signal(false);
  protected readonly sections = signal<Record<string, SectionState>>({});
  protected readonly recs = signal<{ id: string | null; text: string }[]>([]);
  protected readonly recsDirty = signal(false);

  protected readonly versionMode = computed(() => { const v = Number(this.n()); return Number.isFinite(v) && v > 0 ? v : null; });
  protected readonly allowed = computed(() => new Set(this.versionMode() ? (['print'] as ReportAction[]) : (this.report()?.allowedActions ?? [])));
  protected readonly editable = computed(() => this.allowed().has('edit') && !this.inPanel() && !this.versionMode());
  protected readonly primary = computed(() => PRIMARY.find((a) => this.allowed().has(a)) ?? null);
  /** Primary actions after the first (an approved report can be issued or revised) stay reachable as secondary buttons. */
  protected readonly secondary = computed(() => [...PRIMARY.filter((a) => a !== this.primary() && this.allowed().has(a)), ...SECONDARY.filter((a) => this.allowed().has(a))]);
  protected readonly more = computed(() => MORE.filter((a) => this.allowed().has(a) && (a !== 'delete' || this.canDeleteNow())));
  protected readonly canDecide = computed(() => this.allowed().has('decide'));
  protected readonly canDeleteNow = computed(() => {
    const a = this.report()?.archive;
    return !!a && new Date(`${a.deleteAvailableFrom}T00:00:00`).getTime() <= Date.now();
  });
  protected readonly shownHistory = computed(() => (this.allHistory() ? this.history() : this.history().slice(0, HISTORY_SHORT)));
  protected readonly textSections = computed(() => (this.report()?.sections ?? []).filter((s) => s.kind === 'text'));
  protected readonly hasRecsSection = computed(() => (this.report()?.sections ?? []).some((s) => s.kind === 'recommendations'));
  protected readonly unsaved = computed(() => Object.values(this.sections()).some((s) => s.state === 'dirty' || s.state === 'saving') || this.recsDirty());
  /** Feature 11: the API offers `add_document` on an open report to people who may add documents. */
  protected readonly canReadDocuments = inject(AuthStore).has(P.documents.read);
  protected readonly documentRecord = computed(() => { const r = this.report(); return r && this.allowed().has('add_document') ? { kind: 'report' as const, reference: r.reference } : null; });
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor() {
    const destroy = inject(DestroyRef);
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const ref = this.reference();
      this.versionMode();
      untracked(() => {
        this.report.set(null);
        this.sections.set({});
        void this.load();
        if (this.inPanel()) this.notifications.readFor(`/reports/${ref}`);
      });
    });
    effect(() => { const r = this.report(); if (!this.inPanel() && r) untracked(() => this.crumb.extra.set(r.reference)); });
    destroy.onDestroy(() => {
      for (const key of [...this.timers.keys()]) void this.flush(key);
      if (!this.inPanel()) this.crumb.extra.set('');
    });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  protected date(d: string | null | undefined): string { return d ? formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang()) : ''; }
  protected dateTime(d: string | null | undefined): string { return d ? formatDateTime(d, this.language.lang()) : ''; }
  protected icon(a: ReportAction): IconName { return ICON[a] ?? 'more'; }
  protected title(s: { titleAr: string; titleEn: string }): string { return this.language.pick(s.titleAr, s.titleEn); }
  protected typeName(r: ReportDetail): string { return this.language.pick(r.type.nameAr, r.type.nameEn); }
  protected templateName(r: ReportDetail): string { return r.templateNameAr || r.templateNameEn ? this.language.pick(r.templateNameAr ?? '', r.templateNameEn ?? '') : ''; }
  protected stepName(h: ApprovalHistoryItem): string { return h.stepNameAr || h.stepNameEn ? this.language.pick(h.stepNameAr ?? '', h.stepNameEn ?? '') : ''; }
  protected historyIcon(h: ApprovalHistoryItem): IconName {
    return h.action === 'approved' || h.action === 'finalised' || h.action === 'approved_by_default' ? 'check' : h.action === 'returned' || h.action === 'recalled' ? 'undo' : h.action === 'approver_changed' ? 'transfer' : 'send';
  }
  protected sectionState(key: string): SectionState | null { return this.sections()[key] ?? null; }
  protected waiting(r: ReportDetail): string {
    const s = r.steps.find((x) => x.state === 'current');
    const u = s?.approver ?? s?.user;
    return u ? this.name(u) : '';
  }

  async load(): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const r = await firstValueFrom(this.api.get(ref));
      if (ref !== this.reference()) return;
      this.report.set(r);
      this.notFound.set(false);
      this.syncEditors(r);
      firstValueFrom(this.api.history(r.id)).then((h) => this.history.set([...h].reverse())).catch(() => undefined);
      if (!this.inPanel()) firstValueFrom(this.api.versions(r.id)).then((v) => this.versions.set(v)).catch(() => undefined);
      const n = this.versionMode();
      if (n) {
        const v = await firstValueFrom(this.api.version(r.id, n));
        this.snapshot.set({ item: v.version, snap: v.snapshot });
      } else this.snapshot.set(null);
    } catch (e) {
      this.notFound.set(e instanceof ApiError && (e.status === 404 || e.status === 403));
      this.error.set(errorMessage(this.language, e));
    }
  }

  /** Editors keep what the person is typing; only clean sections take the server's text. */
  private syncEditors(r: ReportDetail): void {
    if (!r.allowedActions.includes('edit')) { this.sections.set({}); return; }
    const now = this.sections();
    const next: Record<string, SectionState> = {};
    for (const s of r.sections.filter((x) => x.kind === 'text')) {
      const cur = now[s.key];
      next[s.key] = cur && cur.state !== 'saved' ? cur : { body: s.body ?? '', version: s.version, state: 'saved', savedAt: s.updatedAt };
    }
    this.sections.set(next);
    if (!this.recsDirty()) this.recs.set(r.recommendations.map((x) => ({ id: x.id, text: x.text })));
  }

  // ── section editors (row 4 A): autosave a moment after typing stops, and on leaving the field ──
  protected edit(key: string, body: string): void {
    const s = this.sections()[key];
    if (!s || s.body === body) return;
    this.sections.update((m) => ({ ...m, [key]: { ...s, body, state: s.state === 'conflict' ? 'conflict' : 'dirty' } }));
    if (s.state === 'conflict') return;
    const t = this.timers.get(key);
    if (t) clearTimeout(t);
    this.timers.set(key, setTimeout(() => void this.flush(key), AUTOSAVE_MS));
  }

  protected async flush(key: string): Promise<void> {
    const t = this.timers.get(key);
    if (t) { clearTimeout(t); this.timers.delete(key); }
    const r = this.report();
    const s = this.sections()[key];
    if (!r || !s || s.state !== 'dirty') return;
    this.sections.update((m) => ({ ...m, [key]: { ...s, state: 'saving' } }));
    try {
      const saved = await firstValueFrom(this.api.saveSection(r.id, key, s.body.trim() ? s.body : null, s.version));
      const now = this.sections()[key];
      // Typing went on while saving: keep it dirty on the new version and save again.
      const again = now && now.body !== s.body;
      this.sections.update((m) => ({ ...m, [key]: { body: now?.body ?? s.body, version: saved.version, state: again ? 'dirty' : 'saved', savedAt: saved.updatedAt } }));
      if (again) this.timers.set(key, setTimeout(() => void this.flush(key), AUTOSAVE_MS));
    } catch (e) {
      const conflict = e instanceof ApiError && (e.code === 'Report.SectionConflict' || e.status === 409);
      this.sections.update((m) => ({ ...m, [key]: { ...this.sections()[key], state: conflict ? 'conflict' : 'error' } }));
      if (!conflict) this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  /** Conflict: take the other person's text (theirs wins; the person can paste theirs back). */
  protected async reloadSection(key: string): Promise<void> {
    this.sections.update((m) => { const c = { ...m }; delete c[key]; return c; });
    await this.load();
  }

  // ── recommendations editor ──
  protected addRec(): void { this.recs.update((l) => [...l, { id: null, text: '' }]); this.recsDirty.set(true); }
  protected setRec(i: number, text: string): void { this.recs.update((l) => l.map((x, n) => (n === i ? { ...x, text } : x))); this.recsDirty.set(true); }
  protected removeRec(i: number): void { this.recs.update((l) => l.filter((_, n) => n !== i)); this.recsDirty.set(true); }
  protected moveRec(e: CdkDragDrop<unknown>): void {
    if (e.previousIndex === e.currentIndex) return;
    const l = [...this.recs()];
    moveItemInArray(l, e.previousIndex, e.currentIndex);
    this.recs.set(l);
    this.recsDirty.set(true);
  }
  protected async saveRecs(): Promise<void> {
    const r = this.report();
    if (!r) return;
    const items = this.recs().map((x) => ({ id: x.id, text: x.text.trim() })).filter((x) => x.text);
    this.recsDirty.set(false);
    await this.simple(() => this.api.saveRecommendations(r.id, items, r.version), () => this.recsDirty.set(true));
  }
  protected followUpOf(rec: Recommendation): Recommendation { return rec; }

  // ── actions ──
  protected async run(action: ReportAction): Promise<void> {
    const r = this.report();
    if (!r) return;
    if (this.unsaved() && action !== 'print') { for (const k of Object.keys(this.sections())) await this.flush(k); }
    switch (action) {
      case 'submit': this.open(ReportSubmitDialogComponent, r, '600px'); return;
      case 'finalise': this.confirm('finalise', () => this.api.finalise(r.id, r.version)); return;
      case 'recall': this.confirm('recall', () => this.api.recall(r.id, r.version)); return;
      case 'discard_revision': this.confirm('discard_revision', () => this.api.discardRevision(r.id, r.version), true); return;
      case 'revise': this.reason('revise', false, (t) => this.api.revise(r.id, t, r.version)); return;
      case 'cancel': this.reason('cancel', true, (t) => this.api.cancel(r.id, t, r.version)); return;
      case 'archive': this.reason('archive', false, (t) => this.api.archive(r.id, t, r.version)); return;
      case 'unarchive': this.reason('unarchive', false, (t) => this.api.unarchive(r.id, t, r.version)); return;
      case 'issue': this.open(ReportIssueDialogComponent, r, '560px'); return;
      case 'edit': this.open(ReportEditDialogComponent, r, '600px'); return;
      case 'change_confidentiality': this.open(ReportLevelDialogComponent, r, '480px'); return;
      case 'manage_people': this.person('people'); return;
      case 'change_author': this.person('author'); return;
      case 'change_approver': this.person('approver'); return;
      case 'distribute': this.person('distribute'); return;
      case 'print': this.print(); return;
      case 'delete': this.delete(r); return;
      default: return;
    }
  }

  /** Approve or return (row 6 A); phones get a bottom sheet (row 10 C). */
  protected decide(decision: 'approve' | 'return'): void {
    const r = this.report();
    if (!r) return;
    const done = (ok: unknown) => { if (ok) { this.snack.open(this.language.t(`reports.decide.done.${decision}`), undefined, { duration: 5000 }); void this.afterChange(); } };
    if (this.viewport.phone()) this.sheet.open(ReportDecideComponent, { data: { report: r, decision } }).afterDismissed().subscribe(done);
    else this.dialog.open(ReportDecideComponent, { data: { report: r, decision }, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe(done);
  }

  protected followUp(rec: Recommendation): void {
    const r = this.report();
    if (!r) return;
    this.dialog.open(ReportFollowUpDialogComponent, { data: { report: r, recommendation: rec }, width: '600px', maxWidth: '96vw' }).afterClosed().subscribe((res) => {
      if (!res) return;
      this.snack.open(this.language.t('reports.dialog.followUp.done', { reference: (res as { taskReference: string }).taskReference }), undefined, { duration: 6000 });
      void this.afterChange();
    });
  }

  protected openFull(): void {
    const r = this.report();
    if (r) { this.panel.close(); void this.router.navigate(['/reports', r.reference]); }
  }

  private print(): void {
    const r = this.report();
    if (!r) return;
    const n = this.versionMode();
    const url = this.router.serializeUrl(this.router.createUrlTree(['/reports', r.reference, 'print'], { queryParams: n ? { v: n } : {} }));
    window.open(url, '_blank', 'noopener');
  }

  private person(mode: PersonMode): void {
    const r = this.report();
    if (!r) return;
    this.dialog.open(ReportPersonDialogComponent, { data: { report: r, mode }, width: '560px', maxWidth: '96vw' }).afterClosed()
      .subscribe((res) => { if (res) { this.added(res); if (mode === 'distribute') this.snack.open(this.language.t('reports.dialog.distribute.done'), undefined, { duration: 5000 }); void this.afterChange(); } });
  }

  private open<T>(component: Type<T>, data: unknown, width: string): void {
    this.dialog.open(component, { data, width, maxWidth: '96vw' }).afterClosed().subscribe((res) => { if (res) { this.added(res); void this.afterChange(); } });
  }

  private added(res: unknown): void {
    const people = (res as { addedToWorkItem?: UserReference[] }).addedToWorkItem ?? [];
    if (people.length) this.snack.open(this.language.t('reports.t4.added', { names: people.map((p) => this.name(p)).join('، ') }), undefined, { duration: 6000 });
  }

  private confirm(action: string, call: () => Observable<unknown>, danger = false): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: { title: this.language.t(`reports.dialog.${action}.title`), body: this.language.t(`reports.dialog.${action}.body`), confirm: this.language.t(`reports.actions.${action}`), danger },
      width: '480px',
    }).afterClosed().subscribe((ok) => { if (ok) void this.simple(call); });
  }

  private reason(action: string, required: boolean, call: (t: string | null) => Observable<unknown>): void {
    const data: ReasonDialogData = {
      title: `reports.dialog.${action}.title`, confirm: `reports.actions.${action}`, body: `reports.dialog.${action}.body`, required,
      danger: action === 'cancel', run: (t) => firstValueFrom(call(t)),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' }).afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); });
  }

  private delete(r: ReportDetail): void {
    this.dialog.open(ReportDeleteDialogComponent, { data: r, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.snack.open(this.language.t('reports.dialog.delete.done', { reference: r.reference }), undefined, { duration: 6000 });
      this.store.notifyChanged(null);
      if (this.inPanel()) this.panel.close();
      else void this.router.navigate(['/reports']);
    });
  }

  private async simple(call: () => Observable<unknown>, onError?: () => void): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.afterChange();
    } catch (e) {
      onError?.();
      if (e instanceof ApiError && e.code === 'Report.Concurrency') this.stale.set(true);
      else this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async afterChange(): Promise<void> {
    this.store.notifyChanged(this.reference());
    this.reloadKey.update((k) => k + 1);
    await this.load();
  }
}

export type { ReportSection };
