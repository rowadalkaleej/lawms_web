import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime } from '../../../core/util/format';
import { PersonComponent, personName } from '../../work-items/shared/chips';
import { formatBytes, kindTag } from '../../work-items/shared/files';
import { DocumentEvent, DocumentVersion } from '../data/document.models';
import { isPreviewed } from './document-rules';

export type VersionAction = 'preview' | 'download' | 'approve' | 'unapprove' | 'withdraw';
export interface VersionRequest { action: VersionAction; version: DocumentVersion; }

/** Every version, newest first (06-frontend §2). The buttons follow the server's flags on each version. */
@Component({
  selector: 'lawms-document-versions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, PersonComponent],
  template: `
    <ol class="list" data-testid="document-versions">
      @for (v of versions(); track v.number) {
        <li [class.on]="v.number === current()" [class.gone]="!!v.withdrawn" [attr.data-number]="v.number" data-testid="version-row">
          <span class="tile" [class]="'tile k-' + v.kind" aria-hidden="true">{{ tag(v) }}</span>
          <div class="b">
            <div class="t"><strong>{{ 'documents.versionN' | t: { n: v.number } }}</strong>
              @if (v.number === current()) { <span class="wi-chip cur" data-testid="version-current">{{ 'documents.current' | t }}</span> }
              @if (v.approved; as a) { <span class="wi-chip ok" data-testid="version-approved"><lawms-icon name="check" [size]="13" />{{ (a.byDefault ? 'documents.approvedByDefault' : 'documents.approved') | t }}</span> }
              @if (v.withdrawn) { <span class="wi-chip" data-testid="version-withdrawn"><lawms-icon name="ban" [size]="13" />{{ 'documents.withdrawn' | t }}</span> }
              @if (v.scanStatus === 'pending') { <span class="wi-chip warn" data-testid="version-pending"><lawms-icon name="clock" [size]="13" />{{ 'documents.scanPending' | t }}</span> }
              @if (v.scanStatus === 'infected') { <span class="wi-chip bad" data-testid="version-infected"><lawms-icon name="alert" [size]="13" />{{ 'documents.infected' | t }}</span> }
            </div>
            @if (v.name) { <div class="nm"><bdi class="ltr">{{ v.name }}</bdi> <small>{{ size(v) }}</small></div> }
            <div class="m"><lawms-wi-person [user]="v.uploadedBy" [size]="20" /> · {{ when(v.uploadedAtUtc) }}</div>
            @if (v.note) { <p class="note">{{ v.note }}</p> }
            @if (v.approved; as a) { @if (!a.byDefault) { <small class="m">{{ 'documents.approvedBy' | t: { name: name(a), date: when(a.atUtc) } }}</small> } }
            @if (v.withdrawn; as w) { <small class="m" data-testid="version-withdrawn-by">{{ 'documents.withdrawnBy' | t: { name: name(w), date: when(w.atUtc) } }}@if (w.reason) { · {{ w.reason }} }</small> }
          </div>
          <div class="acts">
            @if (previewed(v)) { <button mat-icon-button type="button" (click)="ask('preview', v)" [attr.aria-label]="label('documents.versionActions.preview', v)" data-testid="version-preview"><lawms-icon name="eye" [size]="17" /></button> }
            @if (v.canDownload) { <button mat-icon-button type="button" (click)="ask('download', v)" [attr.aria-label]="label('documents.versionActions.download', v)" data-testid="version-download"><lawms-icon name="download" [size]="17" /></button> }
            @if (v.canApprove) { <button mat-stroked-button type="button" [disabled]="busy()" (click)="ask('approve', v)" data-testid="version-approve"><lawms-icon name="check" [size]="15" class="gap" />{{ 'documents.versionActions.approve' | t }}</button> }
            @if (v.canUnapprove) { <button mat-button type="button" [disabled]="busy()" (click)="ask('unapprove', v)" data-testid="version-unapprove">{{ 'documents.versionActions.unapprove' | t }}</button> }
            @if (v.canWithdraw) { <button mat-button type="button" [disabled]="busy()" (click)="ask('withdraw', v)" data-testid="version-withdraw">{{ 'documents.versionActions.withdraw' | t }}</button> }
          </div>
        </li>
      }
    </ol>
  `,
  styles: `
    .list { list-style: none; margin: 0; padding: 0; }
    li { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; padding: 12px 0; border-bottom: 1px solid var(--lawms-line); font-size: 14px; } li:last-child { border-bottom: 0; }
    .b { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .t { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; } .nm { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; overflow-wrap: anywhere; }
    .m, small { color: var(--lawms-muted); font-size: 13px; } .m { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; line-height: 1.6; }
    .note { margin: 0; line-height: 1.7; white-space: pre-line; overflow-wrap: anywhere; }
    .acts { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; } .gap { margin-inline-end: 6px; }
    .tile { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 30px; border-radius: 9px; font-size: 10.5px; font-weight: 700; background: #eef0f3; color: #4a4f5a; }
    .k-pdf { background: #fdecec; color: var(--lawms-red-text); } .k-word { background: #e3eefc; color: #1f4fa3; } .k-powerpoint { background: #feebdb; color: var(--lawms-orange-text); }
    .k-excel, .k-csv, .k-image { background: #e3f5ea; color: var(--lawms-green-text); }
    .cur { background: var(--lawms-tint); color: var(--lawms-navy); } .ok { background: #e3f5ea; color: var(--lawms-green-text); }
    .warn { background: #feebdb; color: var(--lawms-orange-text); } .bad { background: #fdecec; color: var(--lawms-red-text); }
    .gone strong { text-decoration: line-through; color: var(--lawms-muted); }
  `,
})
export class DocumentVersionsComponent {
  readonly versions = input.required<DocumentVersion[]>();
  readonly current = input.required<number | null>();
  readonly busy = input(false);
  readonly act = output<VersionRequest>();
  private readonly language = inject(LanguageService);

  protected previewed(v: DocumentVersion): boolean { return isPreviewed(v); }
  protected tag(v: DocumentVersion): string { return v.kind ? kindTag(v.kind, v.name ?? '') : '—'; }
  protected size(v: DocumentVersion): string { return v.sizeBytes === null ? '' : formatBytes(v.sizeBytes, this.language.lang()); }
  protected when(d: string): string { return formatDateTime(d, this.language.lang()); }
  protected name(e: Pick<DocumentEvent, 'by'>): string { return personName(this.language, e.by); }
  protected label(key: string, v: DocumentVersion): string { return this.language.t(key, { n: v.number }); }
  protected ask(action: VersionAction, version: DocumentVersion): void { this.act.emit({ action, version }); }
}
