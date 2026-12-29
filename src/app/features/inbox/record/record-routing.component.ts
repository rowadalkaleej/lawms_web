import { ChangeDetectionStrategy, Component, Directive, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { CHIPS, personName } from '../../work-items/shared/chips';
import { InboxApi } from '../data/inbox.api';
import { InboxCountsService } from '../data/inbox-counts.service';
import { RoutingOptions, SendRoutingResponse, SubjectKind } from '../data/inbox.models';
import { openSendRouting } from '../send/send-routing.dialog';

/** Loads what the caller may send on a record (GET /routings/options) when they hold inbox.read. */
@Directive()
abstract class RecordRoutingBase {
  readonly kind = input.required<SubjectKind>();
  readonly recordId = input.required<string>();
  /** Bump to load again (after a status change on the record). */
  readonly reloadKey = input(0);
  protected readonly api = inject(InboxApi);
  protected readonly language = inject(LanguageService);
  private readonly auth = inject(AuthStore);
  protected readonly options = signal<RoutingOptions | null>(null);

  constructor() {
    effect(() => {
      const kind = this.kind(), id = this.recordId(), key = this.reloadKey();
      untracked(() => void this.load(kind, id, key > 0));
    });
  }

  protected async load(kind: SubjectKind, id: string, fresh = false): Promise<void> {
    if (!this.auth.has(P.inbox.read)) { this.options.set(null); return; }
    try { this.options.set(await firstValueFrom(this.api.options(kind, id, fresh))); } catch { this.options.set(null); }
  }
}

/**
 * "Route" button for a record header (07 06-frontend §1: Forward / Delegate / Transfer): one button opening the send
 * dialog with the purposes the server allows here. Shown only when there is at least one.
 */
@Component({
  selector: 'lawms-route-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `@if (options()?.purposes?.length) {
    <button mat-stroked-button type="button" (click)="open()" data-testid="route-record"><lawms-icon name="send" [size]="16" class="gap" />{{ label() | t }}</button>
  }`,
  styles: `.gap { margin-inline-end: 6px; }`,
})
export class RouteButtonComponent extends RecordRoutingBase {
  readonly reference = input.required<string>();
  readonly title = input<string | null>(null);
  readonly label = input('inbox.route');
  /** After a send: the record may have changed (transfer, members added). */
  readonly sent = output<SendRoutingResponse>();
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly counts = inject(InboxCountsService);

  protected async open(): Promise<void> {
    const o = this.options();
    if (!o) return;
    const res = await openSendRouting(this.dialog, { kind: this.kind(), id: this.recordId(), reference: this.reference(), title: this.title(), purposes: o.purposes });
    if (!res) return;
    this.snack.open(this.language.t('inbox.send.sent', { refs: res.routings.map((r) => r.reference).join('، ') }), undefined, { duration: 4000 });
    void this.counts.refresh();
    void this.load(this.kind(), this.recordId(), true);
    this.sent.emit(res);
  }
}

/** "Delegated to X (RT-…)" on a record with an active delegation; the delegate sees "You are working on this for …". */
@Component({
  selector: 'lawms-delegation-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent, ...CHIPS],
  template: `@if (options()?.activeDelegation; as d) {
    <div class="banner" data-testid="delegation-banner">
      <lawms-icon name="user" [size]="18" />
      <div class="grow">
        @if (isDelegate()) { <strong>{{ 'inbox.delegation.youAct' | t: { name: name(d.delegatedBy) } }}</strong> }
        @else { <strong>{{ 'inbox.delegation.to' | t: { name: name(d.delegate) } }}</strong> }
        <small><a class="ltr" [routerLink]="['/inbox', d.routingReference]">{{ d.routingReference }}</a>@if (d.dueDate) { · {{ 'inbox.delegation.until' | t: { date: date(d.dueDate) } }} }</small>
      </div>
    </div>
  }`,
  styles: `
    .banner { display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: 16px; background: #fdf0f8; border: 1px solid #f5c6e4; color: #7c1658; }
    .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    small { font-size: 13px; }
  `,
})
export class DelegationBannerComponent extends RecordRoutingBase {
  private readonly me = inject(AuthStore);
  protected readonly isDelegate = computed(() => this.options()?.activeDelegation?.delegate?.id === this.me.user()?.id);
  protected name(u: Parameters<typeof personName>[1]): string { return personName(this.language, u); }
  protected date(d: string): string { return formatDate(`${d}T00:00:00`, this.language.lang()); }
}
