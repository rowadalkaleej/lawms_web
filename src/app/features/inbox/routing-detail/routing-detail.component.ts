import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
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
import { safeLink } from '../../../core/notifications/notification-links';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDateTime } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { ReasonDialogComponent, ReasonDialogData } from '../../work-items/dialogs/reason.dialog';
import { CHIPS } from '../../work-items/shared/chips';
import { InboxApi, RoutingActionRoute } from '../data/inbox.api';
import { InboxCountsService } from '../data/inbox-counts.service';
import { RoutingAction, RoutingDetail, RoutingLink, RoutingPurpose, SubjectKind } from '../data/inbox.models';
import { openSendRouting } from '../send/send-routing.dialog';
import { ROUTING_CHIPS } from '../shared/routing-chips';

/** Purposes a routing can be forwarded as, by the kind of record (RoutingPurposes.Forwardable, 10 03-design §8). */
export const FORWARDABLE: Record<SubjectKind, readonly RoutingPurpose[]> = {
  work_item: ['action', 'response', 'coordination', 'information'],
  task: ['action', 'response', 'coordination', 'information'],
  correspondence: ['action', 'response', 'information'],
  report: ['information'],
  document: ['information'],
};
const PRIMARY: readonly RoutingAction[] = ['acknowledge', 'start', 'complete', 'mark_read', 'resend'];
const SECONDARY: readonly RoutingAction[] = ['return', 'forward', 'open_record'];
const MORE: readonly RoutingAction[] = ['cancel'];
const ICON: Record<RoutingAction, IconName> = {
  acknowledge: 'check', start: 'play', complete: 'checks', mark_read: 'eye', return: 'undo', forward: 'send', cancel: 'ban', resend: 'refresh', open_record: 'expand',
};
const ROUTE: Partial<Record<RoutingAction, RoutingActionRoute>> = { acknowledge: 'acknowledge', start: 'start', mark_read: 'mark-read' };

/** Splits the server's allowed actions into the main button, outlined ones and "More" (same rule as tasks). */
export function routingActionGroups(allowed: readonly RoutingAction[]): { primary: RoutingAction | null; secondary: RoutingAction[]; more: RoutingAction[] } {
  const set = new Set(allowed);
  const main = PRIMARY.filter((a) => set.has(a));
  return { primary: main[0] ?? null, secondary: [...main.slice(1), ...SECONDARY.filter((a) => set.has(a))], more: MORE.filter((a) => set.has(a)) };
}

/**
 * One routing: in the side panel (one scroll, like Task Panel A) and as its own page /inbox/:reference (Page B style card).
 * Opening an information routing that needs no acknowledgment completes it on the server (Q18).
 */
@Component({
  selector: 'lawms-routing-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatMenuModule, RouterLink, TranslatePipe, IconComponent, ...CHIPS, ...ROUTING_CHIPS],
  templateUrl: './routing-detail.component.html',
  styleUrl: './routing-detail.component.scss',
})
export class RoutingDetailComponent {
  readonly reference = input.required<string>();
  readonly inPanel = input(false);

  private readonly api = inject(InboxApi);
  private readonly counts = inject(InboxCountsService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly crumb = inject(PageCrumb);
  private readonly notifications = inject(NotificationsStore);
  protected readonly language = inject(LanguageService);

  protected readonly r = signal<RoutingDetail | null>(null);
  protected readonly error = signal('');
  protected readonly notFound = signal(false);
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly groups = computed(() => routingActionGroups(this.r()?.allowedActions ?? []));
  protected readonly timeline = computed(() => {
    const r = this.r();
    if (!r) return [];
    const rows: { key: string; at: string }[] = [{ key: 'sent', at: r.createdAt }];
    if (r.acknowledgedAt) rows.push({ key: 'acknowledged', at: r.acknowledgedAt });
    if (r.startedAt) rows.push({ key: 'started', at: r.startedAt });
    if (r.finishedAt) rows.push({ key: r.status, at: r.finishedAt });
    return rows;
  });

  constructor() {
    const destroy = inject(DestroyRef);
    effect(() => {
      const ref = this.reference();
      untracked(() => {
        this.r.set(null);
        void this.load(true);
        this.notifications.readFor(`/inbox/${ref}`);
      });
    });
    effect(() => { const r = this.r(); if (!this.inPanel() && r) untracked(() => this.crumb.extra.set(r.reference)); });
    destroy.onDestroy(() => { if (!this.inPanel()) this.crumb.extra.set(''); });
  }

  protected icon(a: RoutingAction): IconName { return ICON[a]; }
  protected when(d: string | null | undefined): string { return d ? formatDateTime(d, this.language.lang()) : ''; }
  protected recordLink(r: RoutingDetail): string | null { return safeLink(r.subject.link); }

  async load(first = false): Promise<void> {
    const ref = this.reference();
    this.error.set('');
    this.stale.set(false);
    try {
      const r = await firstValueFrom(this.api.get(ref));
      if (ref !== this.reference()) return;
      this.r.set(r);
      this.notFound.set(false);
      // The server may have completed an information routing on open: refresh the badge and lists.
      if (first && r.purpose === 'information') this.changed();
    } catch (e) {
      this.notFound.set(e instanceof ApiError && e.status === 404);
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected run(a: RoutingAction): void {
    const r = this.r();
    if (!r) return;
    const route = ROUTE[a];
    if (route) { void this.simple(() => this.api.act(r.id, route, r.version)); return; }
    switch (a) {
      case 'complete':
        this.reason({ title: 'inbox.actions.complete', confirm: 'inbox.actions.complete', label: 'inbox.fields.response', required: r.purpose === 'response', max: 4000,
          run: (t) => firstValueFrom(this.api.act(r.id, 'complete', r.version, t)) });
        return;
      case 'return':
        this.reason({ title: 'inbox.actions.return', confirm: 'inbox.actions.return', body: 'inbox.returnHint', required: true,
          run: (t) => firstValueFrom(this.api.act(r.id, 'return', r.version, t)) });
        return;
      case 'cancel':
        this.reason({ title: 'inbox.actions.cancel', confirm: 'inbox.actions.cancel', danger: true,
          run: (t) => firstValueFrom(this.api.act(r.id, 'cancel', r.version, t)) });
        return;
      case 'forward':
        void this.send({ kind: r.subject.kind, id: r.subject.id, reference: r.subject.reference, title: r.subject.title, purposes: [...FORWARDABLE[r.subject.kind]],
          forwardOf: { id: r.id, reference: r.reference } });
        return;
      case 'resend':
        void this.send({ kind: r.subject.kind, id: r.subject.id, reference: r.subject.reference, title: r.subject.title, purposes: [r.purpose],
          resendOf: { id: r.id, purpose: r.purpose, recipient: r.to, instructions: r.instructions } });
        return;
      case 'open_record': this.openRecord(r); return;
    }
  }

  protected openRecord(r: RoutingDetail): void {
    const link = this.recordLink(r);
    if (link) void this.router.navigateByUrl(link);
  }

  protected openLink(l: RoutingLink): void {
    if (this.inPanel()) {
      this.panel.open({ component: RoutingDetailComponent, inputs: { reference: l.reference, inPanel: true }, title: 'inbox.detail.panelTitle', fullPageUrl: ['/inbox', l.reference] });
    } else {
      void this.router.navigate(['/inbox', l.reference]);
    }
  }

  private async send(target: Parameters<typeof openSendRouting>[1]): Promise<void> {
    const res = await openSendRouting(this.dialog, target);
    if (!res) return;
    this.snack.open(this.language.t('inbox.send.sent', { refs: res.routings.map((x) => x.reference).join('، ') }), undefined, { duration: 4000 });
    await this.load();
    this.changed();
  }

  private reason(data: ReasonDialogData): void {
    this.dialog.open(ReasonDialogComponent, { data, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (ok) { void this.load(); this.changed(); }
    });
  }

  private async simple(call: () => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(call());
      await this.load();
      this.changed();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'Routing.Concurrency') this.stale.set(true);
      else this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.busy.set(false);
    }
  }

  private changed(): void {
    void this.counts.refresh();
    this.counts.changed$.next();
  }
}
