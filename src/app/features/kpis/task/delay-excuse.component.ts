import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime } from '../../../core/util/format';
import { personName } from '../../work-items/shared/chips';
import { KpiApi } from '../data/kpi.api';
import { DelayExcuseState, KpiOption } from '../data/kpi.models';

/**
 * Excused delay (design row 14 B, X11): an inline box under the due date of a late task. The assignee asks with a reason;
 * a supervisor on the item (or tasks.extend_deadline) approves or rejects. Approved delays count as on time (Q17).
 */
@Component({
  selector: 'lawms-delay-excuse',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, IconComponent],
  template: `
    @if (state(); as s) {
      @if (s.excuse; as x) {
        <div class="box" [class]="'box st-' + (x.decision ?? 'pending')" data-testid="excuse-box" [attr.data-state]="x.decision ?? 'pending'">
          <strong><lawms-icon [name]="x.decision === 'approved' ? 'check' : x.decision === 'rejected' ? 'x' : 'clock'" [size]="15" />{{ t('excuse.state.' + (x.decision ?? 'pending')) }}</strong>
          <span>{{ reasonLabel(x.reasonKind) }} · {{ x.reason }}</span>
          <small>{{ t('excuse.askedBy', { name: name(x.requestedBy), at: when(x.requestedAtUtc) }) }}@if (x.decidedBy) { · {{ t('excuse.decidedBy', { name: name(x.decidedBy) }) }}}</small>
          @if (x.note) { <small>{{ x.note }}</small> }
          @if (x.canDecide && !x.decision) {
            <input class="in" maxlength="1000" [placeholder]="t('excuse.note')" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="excuse-note" />
            <div class="acts">
              <button mat-stroked-button type="button" [disabled]="busy()" (click)="decide(false)" data-testid="excuse-reject">{{ t('excuse.reject') }}</button>
              <button mat-flat-button type="button" [disabled]="busy()" (click)="decide(true)" data-testid="excuse-approve">{{ t('excuse.approve') }}</button>
            </div>
          }
          @if (s.canRequest && x.decision === 'rejected') { <button mat-button type="button" (click)="ask.set(true)">{{ t('excuse.askAgain') }}</button> }
        </div>
      }
      @if (s.canRequest && (!s.excuse || ask())) {
        <div class="box st-ask" data-testid="excuse-form">
          <strong><lawms-icon name="alert" [size]="15" />{{ t('excuse.question') }}</strong>
          <div class="chips" role="radiogroup" [attr.aria-label]="t('excuse.reason')">
            @for (r of reasons(); track r.value) {
              <button type="button" role="radio" class="chip" [class.on]="kind() === r.value" [attr.aria-checked]="kind() === r.value" (click)="kind.set(r.value)" [attr.data-testid]="'excuse-kind-' + r.value">{{ language.pick(r.labelAr, r.labelEn) }}</button>
            }
          </div>
          <textarea class="in" rows="2" maxlength="1000" [placeholder]="t('excuse.explain')" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="excuse-reason"></textarea>
          <div class="acts"><button mat-flat-button type="button" [disabled]="busy() || !kind() || reason().trim().length < 3" (click)="request()" data-testid="excuse-send">
            <lawms-icon name="send" [size]="15" class="gap" />{{ t('excuse.send') }}</button></div>
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; grid-column: 1 / -1; }
    .box { border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; }
    .box strong { display: inline-flex; gap: 6px; align-items: center; }
    .box small { color: var(--lawms-muted); }
    .st-ask, .st-pending { background: #fff4ea; border: 1px solid #f6c89a; }
    .st-ask strong { color: var(--lawms-red-text); }
    .st-approved { background: #e3f4ea; } .st-approved strong { color: var(--lawms-green-text); }
    .st-rejected { background: #f3f5f9; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid #b8c4dd; background: #fff; color: var(--lawms-navy); font: inherit; font-size: 13px; cursor: pointer; }
    .chip.on { background: var(--lawms-navy); color: #fff; border-color: var(--lawms-navy); }
    .in { border: 1px solid #b8c4dd; border-radius: 10px; padding: 8px 10px; font: inherit; background: #fff; }
    .acts { display: flex; justify-content: flex-end; gap: 8px; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class DelayExcuseComponent {
  readonly taskId = input.required<string>();
  readonly reasons = input<KpiOption[]>([]);
  readonly changed = output<void>();
  private readonly api = inject(KpiApi);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly state = signal<DelayExcuseState | null>(null);
  protected readonly kind = signal('');
  protected readonly reason = signal('');
  protected readonly note = signal('');
  protected readonly ask = signal(false);
  protected readonly busy = signal(false);

  constructor() { effect(() => { void this.load(this.taskId()); }); }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected name(u: Parameters<typeof personName>[1]): string { return personName(this.language, u); }
  protected when(v: string): string { return formatDateTime(v, this.language.lang()); }
  protected reasonLabel(k: string): string { const r = this.reasons().find((x) => x.value === k); return r ? this.language.pick(r.labelAr, r.labelEn) : k; }

  protected async request(): Promise<void> {
    await this.run(() => firstValueFrom(this.api.requestExcuse(this.taskId(), this.kind(), this.reason().trim())));
    this.ask.set(false);
  }
  protected async decide(approve: boolean): Promise<void> { await this.run(() => firstValueFrom(this.api.decideExcuse(this.taskId(), approve, this.note().trim() || null))); }

  private async run(fn: () => Promise<DelayExcuseState>): Promise<void> {
    this.busy.set(true);
    try { this.state.set(await fn()); this.changed.emit(); } catch (e) { this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 }); } finally { this.busy.set(false); }
  }

  private async load(id: string): Promise<void> {
    try { this.state.set(await firstValueFrom(this.api.excuse(id))); } catch { this.state.set(null); }
  }
}
