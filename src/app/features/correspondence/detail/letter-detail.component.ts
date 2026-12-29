import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Type, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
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
import { formatDate } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { UserReference } from '../../admin/admin.models';
import { ConfirmDialogComponent } from '../../admin/shared/confirm-dialog.component';
import { RouteButtonComponent } from '../../inbox/record/record-routing.component';
import { RoutingHistoryComponent } from '../../inbox/record/routing-history.component';
import { RecordDocumentsComponent } from '../../documents/record/record-documents.component';
import { AttachmentsComponent } from '../../work-items/detail/sections/attachments.component';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { CHIPS, personName } from '../../work-items/shared/chips';
import { RegisterLetterComponent } from '../create/register-letter.component';
import { CorrespondenceApi, LetterReasonRoute } from '../data/correspondence.api';
import { LetterAction, LetterDetail } from '../data/correspondence.models';
import { CorrespondenceStore } from '../data/correspondence.store';
import {
  LetterDeadlineDialogComponent, LetterDecideComponent, LetterEditDialogComponent, LetterFollowUpDialogComponent, LetterLinkDialogComponent,
  LetterReopenDialogComponent, LetterResponsibleDialogComponent, LetterSentDialogComponent, LetterSubmitDialogComponent,
} from '../dialogs/letter-dialogs';
import { LetterActivityComponent } from '../shared/letter-activity.component';
import { LETTER_CHIPS } from '../shared/letter-chips';
import { LetterPreviewComponent } from '../shared/letter-preview.component';
import { actionLabel, closeNeedsReason, daysBetween, letterActions, letterThread, nextStep, partyLabel } from '../shared/letter-rules';

const ICON: Partial<Record<LetterAction, IconName>> = {
  edit: 'edit', change_deadline: 'clock', start: 'play', reply: 'undo', close: 'check', reopen: 'undo', submit: 'send', recall: 'undo', mark_sent: 'checks',
  cancel: 'ban', change_responsible: 'transfer', link: 'briefcase', create_follow_up: 'tasks', archive: 'archive', unarchive: 'undo',
};

/**
 * One letter, in the style of the report page (Q23): header with chips, one line that says what is next, the first
 * file and the others, summary, details, the reply thread, follow-up tasks and the histories. One main action, the
 * rest in a menu, all from `allowedActions`. The approver gets a decision bar (at the bottom on phones).
 */
@Component({
  selector: 'lawms-letter-detail',
  host: { '[class.in-panel]': 'inPanel()', '[class.phone]': 'viewport.phone()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, MatButtonModule, MatMenuModule, RouterLink, TranslatePipe, IconComponent, ...CHIPS, ...LETTER_CHIPS, AttachmentsComponent,
    LetterActivityComponent, LetterPreviewComponent, RouteButtonComponent, RoutingHistoryComponent, RecordDocumentsComponent,
  ],
  templateUrl: './letter-detail.component.html',
  styleUrl: './letter-detail.component.scss',
})
export class LetterDetailComponent {
  readonly reference = input.required<string>();
  readonly inPanel = input(false);

  protected readonly api = inject(CorrespondenceApi);
  private readonly store = inject(CorrespondenceStore);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly snack = inject(MatSnackBar);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  protected readonly canRoute = inject(AuthStore).has(P.inbox.read);
  /** Feature 11: the API offers `add_document` on an open letter to people who may add documents. */
  protected readonly canReadDocuments = inject(AuthStore).has(P.documents.read);
  protected readonly documentRecord = computed(() => { const l = this.letter(); return l?.allowedActions.includes('add_document') ? { kind: 'correspondence' as const, reference: l.reference } : null; });
  protected readonly viewport = inject(Viewport);
  protected readonly language = inject(LanguageService);

  protected readonly letter = signal<LetterDetail | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly reloadKey = signal(0);

  protected readonly actions = computed(() => { const l = this.letter(); return l ? letterActions(l) : { primary: null, menu: [] }; });
  protected readonly canDecide = computed(() => this.letter()?.allowedActions.includes('decide') ?? false);
  protected readonly thread = computed(() => { const l = this.letter(); return l ? letterThread(l) : []; });
  protected readonly people = computed<UserReference[]>(() => {
    const l = this.letter();
    return l ? [l.responsible, l.createdBy, l.approval.approver].filter((u): u is UserReference => !!u) : [];
  });
  protected readonly next = computed(() => {
    const l = this.letter();
    const n = l && nextStep(l);
    if (!l || !n) return null;
    const today = this.store.meta()?.today ?? new Date().toISOString().slice(0, 10);
    const when = n.date ? new Intl.RelativeTimeFormat(this.language.lang() === 'ar' ? 'ar-u-nu-latn' : 'en', { numeric: 'auto' }).format(daysBetween(today, n.date), 'day') : '';
    return { tone: n.tone, text: this.language.t(n.key, { when, date: this.date(n.date), name: n.person ? this.name(l.approval.approver) : '' }) };
  });

  constructor() {
    void this.store.ensureMeta().catch(() => undefined);
    effect(() => {
      const ref = this.reference();
      untracked(() => {
        this.letter.set(null);
        void this.load();
        if (this.inPanel()) this.notifications.readFor(`/correspondence/${ref}`);
      });
    });
    effect(() => { const l = this.letter(); if (!this.inPanel() && l) untracked(() => this.crumb.extra.set(l.reference)); });
    inject(DestroyRef).onDestroy(() => { if (!this.inPanel()) this.crumb.extra.set(''); });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  protected date(d: string | null | undefined): string { return d ? formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang()) : ''; }
  protected icon(a: LetterAction): IconName { return ICON[a] ?? 'more'; }
  protected label(a: LetterAction, l: LetterDetail): string { return actionLabel(a, l.direction); }
  protected party(l: LetterDetail): string { return partyLabel(l.direction); }

  async load(): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const l = await firstValueFrom(this.api.get(ref));
      if (ref !== this.reference()) return;
      this.letter.set(l);
      this.notFound.set(false);
    } catch (e) {
      this.notFound.set(e instanceof ApiError && (e.status === 404 || e.status === 403));
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected filesChanged(): void { this.reloadKey.update((k) => k + 1); void this.load(); this.store.notifyChanged(this.reference()); }

  protected run(action: LetterAction): void {
    const l = this.letter();
    if (!l) return;
    switch (action) {
      case 'start': void this.simple(() => this.api.start(l.id, l.version)); return;
      case 'recall': this.confirm('recall', () => this.api.recall(l.id, l.version)); return;
      case 'close':
        if (closeNeedsReason(l)) this.reason('close', true, l, 'correspondence.dialog.close.noReply');
        else this.reason('close', false, l);
        return;
      case 'reopen': this.open(LetterReopenDialogComponent, l, '480px'); return;
      case 'cancel': case 'archive': case 'unarchive': this.reason(action, true, l); return;
      case 'submit': this.open(LetterSubmitDialogComponent, l, '520px'); return;
      case 'mark_sent': this.open(LetterSentDialogComponent, l, '520px'); return;
      case 'edit': this.open(LetterEditDialogComponent, l, '620px'); return;
      case 'change_deadline': this.open(LetterDeadlineDialogComponent, l, '480px'); return;
      case 'change_responsible': this.open(LetterResponsibleDialogComponent, l, '520px'); return;
      case 'link': this.open(LetterLinkDialogComponent, l, '520px'); return;
      case 'create_follow_up': this.open(LetterFollowUpDialogComponent, l, '600px'); return;
      case 'reply': this.reply(l); return;
      default: return;
    }
  }

  /** Approve or return: a dialog, or a bottom sheet on phones. */
  protected decide(decision: 'approve' | 'return'): void {
    const letter = this.letter();
    if (!letter) return;
    const done = (ok: unknown) => {
      if (!ok) return;
      this.snack.open(this.language.t(`correspondence.decide.done.${decision}`), undefined, { duration: 5000 });
      void this.afterChange();
    };
    if (this.viewport.phone()) this.sheet.open(LetterDecideComponent, { data: { letter, decision } }).afterDismissed().subscribe(done);
    else this.dialog.open(LetterDecideComponent, { data: { letter, decision }, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe(done);
  }

  protected openFull(): void { this.panel.close(); void this.router.navigate(['/correspondence', this.reference()]); }

  /** Another letter of the thread: in the panel when we are in it, else its page. */
  protected openLetter(e: Event, reference: string): void {
    e.preventDefault();
    if (this.inPanel()) {
      this.panel.open({ component: LetterDetailComponent, inputs: { reference, inPanel: true }, title: 'correspondence.panelTitle', fullPageUrl: ['/correspondence', reference] });
    } else void this.router.navigate(['/correspondence', reference]);
  }

  private reply(l: LetterDetail): void {
    if (this.viewport.phone()) { void this.router.navigate(['/correspondence/new'], { queryParams: { replyTo: l.reference } }); return; }
    this.panel.open({
      component: RegisterLetterComponent, inputs: { inPanel: true, replyTo: l.reference }, title: l.direction === 'sent' ? 'correspondence.create.answerTitle' : 'correspondence.create.replyTitle', fullPageUrl: ['/correspondence/new'],
      fullPageQuery: { replyTo: l.reference },
    });
  }

  private open<T>(component: Type<T>, letter: LetterDetail, width: string): void {
    this.dialog.open(component, { data: letter, width, maxWidth: '96vw' }).afterClosed().subscribe((res?: { addedToWorkItem?: UserReference[]; taskReference?: string }) => {
      if (!res) return;
      const added = res.addedToWorkItem ?? [];
      if (added.length) this.say('correspondence.dialog.link.added', { names: added.map((p) => this.name(p)).join('، ') });
      if (res.taskReference) this.say('correspondence.dialog.create_follow_up.done', { reference: res.taskReference });
      void this.afterChange();
    });
  }

  private reason(action: LetterReasonRoute, required: boolean, l: LetterDetail, body = `correspondence.dialog.${action}.body`): void {
    const data: ReasonDialogData = {
      title: `correspondence.dialog.${action}.title`, confirm: `correspondence.actions.${action}`, body, required, danger: action === 'cancel',
      run: (t) => firstValueFrom(this.api.withReason(l.id, action, t, l.version)),
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => { if (ok) void this.afterChange(); });
  }

  private confirm(action: LetterAction, call: () => Observable<unknown>): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.language.t(`correspondence.dialog.${action}.title`), body: this.language.t(`correspondence.dialog.${action}.body`),
        confirm: this.language.t(`correspondence.actions.${action}`),
      },
      width: '480px',
    }).afterClosed().subscribe((ok) => { if (ok) void this.simple(call); });
  }

  private async simple(call: () => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.afterChange();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'Correspondence.Concurrency') this.stale.set(true);
      else this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private say(key: string, params: Record<string, string>): void { this.snack.open(this.language.t(key, params), undefined, { duration: 6000 }); }

  protected async afterChange(): Promise<void> {
    this.store.notifyChanged(this.reference());
    this.reloadKey.update((k) => k + 1);
    await this.load();
    // The action ended my own access (the letter was returned, or given to someone else): leave the page.
    if (!this.notFound()) return;
    this.say('correspondence.accessEnded', { reference: this.reference() });
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate(['/correspondence']);
  }
}
