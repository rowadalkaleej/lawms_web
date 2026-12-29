import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Type, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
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
import { formatDate, isolateLtr } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { UserReference } from '../../admin/admin.models';
import { RouteButtonComponent } from '../../inbox/record/record-routing.component';
import { RoutingHistoryComponent } from '../../inbox/record/routing-history.component';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { CHIPS, personName } from '../../work-items/shared/chips';
import { DOCUMENT_LIMITS, DocumentAction, DocumentDetail, DocumentSavedResponse } from '../data/document.models';
import { DocumentReasonRoute, DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import {
  DocumentDeleteDialogComponent, DocumentEditDialogComponent, DocumentLevelDialogComponent, DocumentLinkDialogComponent, DocumentPeopleDialogComponent,
  DocumentVersionDialogComponent, DocumentWhoDialogComponent,
} from '../dialogs/document-dialogs';
import { DocumentActivityComponent } from '../shared/document-activity.component';
import { DOCUMENT_CHIPS } from '../shared/document-chips';
import { DocumentPreviewComponent, DocumentPreviewDialogComponent, downloadVersion } from '../shared/document-preview.component';
import { actionLabel, documentActions, isConflict, isPreviewed } from '../shared/document-rules';
import { DocumentVersionsComponent, VersionRequest } from '../shared/version-list.component';

const ICON: Partial<Record<DocumentAction, IconName>> = {
  add_version: 'upload', edit: 'edit', link: 'briefcase', change_people: 'users', change_level: 'shield', place_hold: 'lock', release_hold: 'unlock', archive: 'archive',
  unarchive: 'undo', delete: 'trash',
};
const REASON_ROUTE: Partial<Record<DocumentAction, DocumentReasonRoute>> = { place_hold: 'hold', release_hold: 'release', archive: 'archive', unarchive: 'unarchive' };

/**
 * One document (06-frontend §2), in the side panel or as a full page: header with chips, the legal hold line, a preview of the current
 * version, every version newest first, details, who it was sent to and history. One main button, "New version", with "Send" beside it; the rest under "More", all from
 * `allowedActions`. The server decides who opens it: someone who is assigned may not hold `documents.read`, so nothing here needs it.
 */
@Component({
  selector: 'lawms-document-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, MatButtonModule, MatMenuModule, RouterLink, TranslatePipe, IconComponent, ...CHIPS, ...DOCUMENT_CHIPS, DocumentActivityComponent,
    DocumentPreviewComponent, DocumentVersionsComponent, RouteButtonComponent, RoutingHistoryComponent,
  ],
  templateUrl: './document-detail.component.html',
  styleUrl: './document-detail.component.scss',
})
export class DocumentDetailComponent {
  readonly reference = input.required<string>();
  readonly inPanel = input(false);

  private readonly api = inject(DocumentsApi);
  private readonly store = inject(DocumentsStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  protected readonly canList = inject(AuthStore).has(P.documents.read);
  protected readonly canRoute = inject(AuthStore).has(P.inbox.read);
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);

  protected readonly doc = signal<DocumentDetail | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly reloadKey = signal(0);

  protected readonly actions = computed(() => documentActions(this.doc()?.allowedActions ?? []));
  protected readonly current = computed(() => { const d = this.doc(); return d?.versions.find((v) => v.number === d.currentNumber) ?? null; });
  /** Not in the side panel and not on phones. */
  protected readonly previewed = computed(() => (!this.inPanel() && !this.viewport.phone() && isPreviewed(this.current()) ? this.current() : null));
  /** "Restricted · 3 people", or that the people of the record open it too. */
  protected readonly whoLabel = computed(() => {
    const d = this.doc();
    if (d?.confidentiality !== 'restricted') return '';
    if (d.audience === 'named') return this.language.t(d.people.length === 1 ? 'documents.people.chipOne' : 'documents.people.chip', { n: d.people.length });
    return d.link?.reference ? this.language.t('documents.people.chipRecord', { reference: isolateLtr(d.link.reference) }) : this.language.t('documents.people.chipHidden');
  });

  constructor() {
    if (this.canList) void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const ref = this.reference();
      untracked(() => {
        this.doc.set(null);
        void this.load();
        if (this.inPanel()) this.notifications.readFor(`/documents/${ref}`);
      });
    });
    effect(() => { const d = this.doc(); if (!this.inPanel() && d) untracked(() => this.crumb.extra.set(d.reference)); });
    inject(DestroyRef).onDestroy(() => { if (!this.inPanel()) this.crumb.extra.set(''); });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  protected date(d: string): string { return formatDate(d, this.language.lang()); }
  protected icon(a: DocumentAction): IconName { return ICON[a] ?? 'more'; }
  protected label(a: DocumentAction, d: DocumentDetail): string { return actionLabel(a, d.ownConfidentiality); }

  async load(): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const d = await firstValueFrom(this.api.get(ref));
      if (ref !== this.reference()) return;
      this.doc.set(d);
      this.notFound.set(false);
    } catch (e) {
      if (ref !== this.reference()) return;
      this.notFound.set(e instanceof ApiError && (e.status === 404 || e.status === 403));
      if (this.notFound()) this.doc.set(null);   // not open to me any more: nothing of it stays on the screen
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected run(action: DocumentAction): void {
    const d = this.doc();
    if (!d) return;
    const route = REASON_ROUTE[action];
    if (route) { this.reason(action, (r) => this.api.withReason(d.id, route, r, d.version)); return; }
    switch (action) {
      case 'add_version': this.newVersion(d); return;
      case 'edit': this.open(DocumentEditDialogComponent, d, '620px'); return;
      case 'link': this.open(DocumentLinkDialogComponent, d, '600px'); return;
      case 'change_people': this.open(DocumentPeopleDialogComponent, d, '560px'); return;
      case 'change_level': this.open(DocumentLevelDialogComponent, d, '560px'); return;
      case 'delete': this.delete(d); return;
      default: return;
    }
  }

  protected onVersion({ action, version }: VersionRequest): void {
    const d = this.doc();
    if (!d) return;
    const data = { documentId: d.id, reference: d.reference, version };
    switch (action) {
      case 'preview': this.dialog.open(DocumentPreviewDialogComponent, { data, width: '960px', maxWidth: '96vw' }); return;
      case 'download': downloadVersion(this.api, data).catch((e) => this.fail(e)); return;
      case 'approve': void this.simple(() => this.api.approve(d.id, version.number, d.version)); return;
      case 'unapprove': this.reason('unapprove', (r) => this.api.unapprove(d.id, version.number, r, d.version)); return;
      case 'withdraw': this.reason('withdraw', (r) => this.api.withdraw(d.id, version.number, r, d.version), true); return;
    }
  }

  protected who(d: DocumentDetail): void { this.dialog.open(DocumentWhoDialogComponent, { data: d, width: '480px', maxWidth: '96vw' }); }
  protected openFull(): void { this.panel.close(); void this.router.navigate(['/documents', this.reference()]); }

  /** Cancelling still reloads when someone else added a version, or when a file was being sent: the server may have stored it. */
  private newVersion(d: DocumentDetail): void {
    const ref = this.dialog.open(DocumentVersionDialogComponent, { data: d, width: '560px', maxWidth: '96vw' });
    const form = ref.componentInstance;
    ref.afterClosed().subscribe((ok) => { if (ok || form.outdated() || form.sent()) void this.afterChange(); });
  }

  private open<T extends { conflict(): boolean }>(component: Type<T>, d: DocumentDetail, width: string): void {
    const ref = this.dialog.open(component, { data: d, width, maxWidth: '96vw' });
    const form = ref.componentInstance;
    ref.afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); else if (form.conflict()) this.stale.set(true); });
  }

  private reason(action: string, call: (reason: string) => Observable<DocumentSavedResponse>, danger = false): void {
    let conflict = false;
    const send = (reason: string) => firstValueFrom(call(reason)).catch((e: unknown) => { conflict = isConflict(e); throw e; });
    const data: ReasonDialogData = {
      title: `documents.dialog.${action}.title`, confirm: `documents.dialog.${action}.confirm`, body: `documents.dialog.${action}.body`, required: true,
      min: DOCUMENT_LIMITS.reasonMin, max: DOCUMENT_LIMITS.reasonMax, danger, run: (t) => send(t ?? ''),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px', maxWidth: '96vw' }).afterClosed()
      .subscribe((ok) => { if (ok) void this.afterChange(); else if (conflict) this.stale.set(true); });
  }

  private delete(d: DocumentDetail): void {
    this.dialog.open(DocumentDeleteDialogComponent, { data: d, width: '560px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.say('documents.dialog.delete.done', d.reference);
      this.store.notifyChanged(null);
      this.leave();
    });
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

  private fail(e: unknown): void {
    if (isConflict(e)) this.stale.set(true);
    else this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
  }
  private say(key: string, reference: string): void { this.snack.open(this.language.t(key, { reference: isolateLtr(reference) }), undefined, { duration: 6000 }); }

  private leave(): void {
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate([this.canList ? '/documents' : '/overview']);
  }

  protected async afterChange(): Promise<void> {
    this.store.notifyChanged(this.reference());
    this.reloadKey.update((k) => k + 1);
    await this.load();
    // The change ended my own access (another level, link or list of people): leave the page.
    if (!this.notFound()) return;
    this.say('documents.accessEnded', this.reference());
    this.leave();
  }
}
