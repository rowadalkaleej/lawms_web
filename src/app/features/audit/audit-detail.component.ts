import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { formatDateTime } from '../../core/util/format';
import { PageCrumb } from '../../layout/page-crumb';
import { AuditApi } from './audit.api';
import { AuditLogDetail } from './audit.models';

/** One audit entry: fields and the old → new diff (06-frontend §3.5). Side panel and full page. */
@Component({
  selector: 'lawms-audit-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    @if (!inPanel()) {
      <button type="button" class="back" (click)="back()"><lawms-icon name="arrow" [size]="16" class="flip" />{{ 'common.back' | t }}</button>
    }
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (entry(); as e) {
      <section class="lawms-card card">
        <header>
          <h1>{{ language.pick(e.actionLabelAr, e.actionLabelEn) }}</h1>
          <span class="lawms-badge" [class]="e.outcome === 'Success' ? 'active' : 'danger'"><span class="dot"></span>{{ 'audit.outcome.' + e.outcome | t }}</span>
        </header>
        @if (e.description) { <p class="desc">{{ e.description }}</p> }
        <dl class="facts">
          <div><dt>{{ 'audit.colTime' | t }}</dt><dd>{{ time(e.timestamp) }}</dd></div>
          <div><dt>{{ 'audit.person' | t }}</dt><dd><span class="lawms-person">@if (e.user) { <lawms-avatar [userId]="e.user.id" [name]="actor(e)" [gender]="e.user.gender" [photoVersion]="e.user.photoVersion" [size]="32" [decorative]="true" /> }{{ actor(e) }}</span>@if (e.user?.email) { <span class="ltr sub">{{ e.user!.email }}</span> }</dd></div>
          <div><dt>{{ 'audit.module' | t }}</dt><dd>{{ e.module ? ('audit.modules.' + e.module | t) : '–' }}</dd></div>
          <div><dt>{{ 'audit.record' | t }}</dt><dd class="ltr">{{ e.entityName }} {{ e.entityId ?? '' }}</dd></div>
          @if (e.failureReason) { <div><dt>{{ 'audit.detail.failure' | t }}</dt><dd>{{ e.failureReason }}</dd></div> }
          <div><dt>{{ 'audit.detail.ip' | t }}</dt><dd class="ltr">{{ e.ipAddress || '–' }}</dd></div>
          <div class="full"><dt>{{ 'audit.detail.device' | t }}</dt><dd class="ltr small">{{ e.userAgent || '–' }}</dd></div>
          @if (e.requestPath) { <div class="full"><dt>{{ 'audit.detail.request' | t }}</dt><dd class="ltr small">{{ e.requestMethod }} {{ e.requestPath }}@if (e.durationMs !== null) { · {{ e.durationMs }} ms }</dd></div> }
        </dl>
      </section>
      <section class="lawms-card card">
        <h2>{{ 'audit.detail.changes' | t }}</h2>
        @if (e.changes.length) {
          <div class="scroll">
            <table data-testid="audit-diff">
              <thead><tr><th scope="col">{{ 'audit.detail.field' | t }}</th><th scope="col">{{ 'audit.detail.old' | t }}</th><th scope="col">{{ 'audit.detail.new' | t }}</th></tr></thead>
              <tbody>
                @for (c of e.changes; track c.field) {
                  <tr><td class="ltr fld">{{ c.field }}</td><td class="old ltr">{{ show(c.old) }}</td><td class="new ltr">{{ show(c.new) }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="muted">{{ 'audit.detail.noChanges' | t }}</p>
        }
      </section>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 14px; }
    .back { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; color: var(--lawms-navy); background: none; border: 0; font: inherit; font-weight: 500; cursor: pointer; padding: 0; }
    :host-context([dir='rtl']) .flip { transform: scaleX(-1); }
    .card { padding: 18px 20px; }
    header { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 21px; color: var(--lawms-navy); }
    h2 { margin: 0 0 10px; font-size: 17px; }
    .desc { margin: 8px 0 0; line-height: 1.7; }
    .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; margin: 14px 0 0; }
    .facts .full { grid-column: 1 / -1; }
    dt { font-size: 12.5px; color: var(--lawms-muted); }
    dd { margin: 2px 0 0; word-break: break-word; }
    .sub { display: block; font-size: 12.5px; color: var(--lawms-muted); }
    .small { font-size: 12.5px; }
    .muted { color: var(--lawms-muted); margin: 0; }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th { text-align: start; padding: 8px 10px; font-weight: 500; color: var(--lawms-muted); font-size: 12.5px; background: #f8fafe; }
    td { padding: 8px 10px; border-top: 1px solid var(--lawms-line); vertical-align: top; word-break: break-word; }
    .fld { font-weight: 500; }
    .old { background: #fdf2f2; color: var(--lawms-red-text); }
    .new { background: #eef9f2; color: var(--lawms-green-text); }
    :host(.in-panel) .card { box-shadow: none; border: 1px solid var(--lawms-line); }
    @media (max-width: 560px) { .facts { grid-template-columns: 1fr; } }
  `,
})
export class AuditDetailComponent {
  readonly id = input.required<string>();
  readonly inPanel = input(false);
  private readonly api = inject(AuditApi);
  private readonly location = inject(Location);
  protected readonly language = inject(LanguageService);
  protected readonly entry = signal<AuditLogDetail | null>(null);
  protected readonly error = signal('');

  constructor() {
    const crumb = inject(PageCrumb);
    effect(() => {
      const e = this.entry();
      if (!this.inPanel() && e) crumb.extra.set(this.language.pick(e.actionLabelAr, e.actionLabelEn));
    });
    effect(() => {
      const id = this.id();
      firstValueFrom(this.api.get(id)).then((e) => { this.entry.set(e); this.error.set(''); }).catch((err) => this.error.set(errorMessage(this.language, err)));
    });
  }

  protected time(v: string): string { return formatDateTime(v, this.language.lang()); }
  protected actor(e: AuditLogDetail): string {
    if (!e.user) return this.language.t('audit.system');
    return this.language.pick(e.user.nameAr, e.user.nameEn) || e.user.email || '';
  }
  /** Values are JSON from the API; sensitive ones come back blank for supervisors. */
  protected show(v: unknown): string {
    if (v === null || v === undefined || v === '') return '–';
    return typeof v === 'string' ? v : JSON.stringify(v);
  }
  protected back(): void { this.location.back(); }
}
