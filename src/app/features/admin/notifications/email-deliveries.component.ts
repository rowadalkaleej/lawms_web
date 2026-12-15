import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { EmailDelivery, EmailDeliverySummary } from '../../../core/notifications/notifications.models';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime } from '../../../core/util/format';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { ConfirmData, ConfirmDialogComponent } from '../shared/confirm-dialog.component';

const STATUSES = ['queued', 'retrying', 'sent', 'failed'] as const;

/** Email delivery log (06-frontend §3.5): counts, a status filter, the list, and "Resend" for failed emails. */
@Component({
  selector: 'lawms-email-deliveries',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatFormFieldModule, MatPaginatorModule, MatSelectModule, MatTooltipModule, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    @if (summary(); as s) {
      <div class="tiles">
        @for (k of tiles; track k.key) {
          <div class="lawms-card tile" [attr.data-tile]="k.key"><span class="ic" [attr.data-tile]="k.key"><lawms-icon [name]="k.icon" [size]="20" /></span>
            <div><div class="lbl">{{ 'notifications.deliveries.' + k.key | t }}</div><strong>{{ s[k.key] }}</strong></div></div>
        }
      </div>
    }
    <section class="lawms-card block">
      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'notifications.deliveries.status' | t }}</mat-label>
          <mat-select [value]="status()" (selectionChange)="setStatus($event.value)" data-testid="delivery-status">
            <mat-option [value]="null">{{ 'common.all' | t }}</mat-option>
            @for (st of statuses; track st) { <mat-option [value]="st">{{ 'notifications.deliveries.statuses.' + st | t }}</mat-option> }
          </mat-select></mat-form-field>
        <button mat-stroked-button type="button" (click)="reload()"><lawms-icon name="refresh" [size]="15" class="gap" />{{ 'notifications.deliveries.refresh' | t }}</button>
      </div>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <div class="scroll">
        <table>
          <thead><tr>
            <th scope="col">{{ 'notifications.deliveries.when' | t }}</th><th scope="col">{{ 'notifications.deliveries.to' | t }}</th>
            <th scope="col">{{ 'notifications.deliveries.subject' | t }}</th><th scope="col">{{ 'notifications.deliveries.status' | t }}</th>
            <th scope="col">{{ 'notifications.deliveries.attempts' | t }}</th><th scope="col"><span class="visually-hidden">{{ 'common.actions' | t }}</span></th>
          </tr></thead>
          <tbody>
            @for (d of items(); track d.id) {
              <tr [attr.data-status]="d.status" data-testid="delivery-row">
                <td class="nowrap">{{ time(d.createdAtUtc) }}</td>
                <td>@if (d.recipient; as r) { <span class="who"><lawms-avatar [userId]="r.id" [name]="name(r)" [gender]="r.gender" [photoVersion]="r.photoVersion" [size]="28" [decorative]="true" />{{ name(r) }}</span> }
                  <span class="addr" dir="ltr">{{ d.toAddress }}</span></td>
                <td><span class="subj">{{ d.subject }}</span><span class="type">{{ language.pick(d.typeLabelAr, d.typeLabelEn) }}</span></td>
                <td><span class="st" [attr.data-status]="d.status">{{ 'notifications.deliveries.statuses.' + d.status | t }}</span>
                  @if (d.lastError) { <span class="err" [matTooltip]="d.lastError">{{ d.lastError }}</span> }</td>
                <td>{{ d.attempts }}</td>
                <td class="end">@if (d.status === 'failed') {
                  <button mat-stroked-button type="button" (click)="resend(d)" data-testid="resend">{{ 'notifications.deliveries.resend' | t }}</button> }</td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="empty">{{ 'notifications.deliveries.empty' | t }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <mat-paginator [length]="total()" [pageSize]="pageSize" [pageIndex]="page() - 1" [hidePageSize]="true" (page)="onPage($event)" />
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; padding-top: 14px; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
    .tile { display: flex; gap: 12px; align-items: center; padding: 14px 16px; }
    .ic { width: 44px; height: 44px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center; background: var(--lawms-tint); color: var(--lawms-navy); }
    .ic[data-tile=failedLast7Days] { background: #fdecea; color: #b3261e; }
    .ic[data-tile=sentLast24Hours] { background: #e3f5ea; color: #11693a; }
    .ic[data-tile=retrying] { background: #feebdb; color: #8a4300; }
    .lbl { font-size: 13px; color: var(--lawms-muted); }
    .tile strong { font-size: 22px; }
    .block { padding: 14px 18px 4px; }
    .filters { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; min-width: 820px; }
    th { text-align: start; padding: 10px; font-weight: 500; color: var(--lawms-muted); font-size: 13px; }
    td { padding: 10px; border-top: 1px solid var(--lawms-line); vertical-align: top; }
    .nowrap { white-space: nowrap; }
    .who { display: inline-flex; align-items: center; gap: 6px; }
    .addr, .type { display: block; font-size: 12.5px; color: var(--lawms-muted); }
    .subj { display: block; }
    .st { font-size: 12px; font-weight: 500; padding: 2px 9px; border-radius: 999px; background: var(--lawms-tint); color: var(--lawms-navy); }
    .st[data-status=sent] { background: #e3f5ea; color: #11693a; }
    .st[data-status=failed] { background: #fdecea; color: #b3261e; }
    .st[data-status=retrying] { background: #feebdb; color: #8a4300; }
    .err { display: block; max-width: 260px; font-size: 12px; color: var(--lawms-red-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 4px; }
    .end { text-align: end; }
    .empty { text-align: center; color: var(--lawms-muted); padding: 28px; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class EmailDeliveriesComponent {
  private readonly api = inject(NotificationsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly statuses = STATUSES;
  protected readonly tiles = [
    { key: 'queued', icon: 'clock' }, { key: 'retrying', icon: 'refresh' }, { key: 'failedLast7Days', icon: 'alert' }, { key: 'sentLast24Hours', icon: 'send' },
  ] as const;
  protected readonly pageSize = 50;

  protected readonly summary = signal<EmailDeliverySummary | null>(null);
  protected readonly items = signal<EmailDelivery[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly status = signal<string | null>(null);
  protected readonly error = signal('');

  constructor() { void this.reload(); }

  protected name(r: { fullNameAr: string; fullNameEn: string }): string { return this.language.pick(r.fullNameAr, r.fullNameEn); }
  protected time(v: string): string { return formatDateTime(v, this.language.lang()); }

  protected setStatus(s: string | null): void { this.status.set(s); this.page.set(1); void this.loadList(); }
  protected onPage(e: PageEvent): void { this.page.set(e.pageIndex + 1); void this.loadList(); }

  protected async reload(): Promise<void> {
    await Promise.all([this.loadList(), firstValueFrom(this.api.deliverySummary()).then((s) => this.summary.set(s)).catch(() => undefined)]);
  }

  protected async resend(d: EmailDelivery): Promise<void> {
    const data: ConfirmData = {
      title: this.language.t('notifications.deliveries.resendTitle'),
      body: this.language.t('notifications.deliveries.resendBody', { address: d.toAddress }),
      confirm: this.language.t('notifications.deliveries.resend'),
    };
    if (!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()))) return;
    try {
      await firstValueFrom(this.api.resend(d.id));
      this.snack.open(this.language.t('notifications.deliveries.resent'), undefined, { duration: 3000 });
      await this.reload();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  private async loadList(): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.deliveries({ status: this.status() ?? undefined }, this.page(), this.pageSize));
      this.items.set(r.items);
      this.total.set(r.totalCount);
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
