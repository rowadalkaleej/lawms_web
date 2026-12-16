import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { formatRelative } from '../../../core/util/format';
import { CHIPS } from '../../work-items/shared/chips';
import { InboxApi } from '../data/inbox.api';
import { RoutingHistoryRow, SubjectKind } from '../data/inbox.models';
import { ROUTING_CHIPS } from '../shared/routing-chips';

export const HISTORY_FIRST = 10;
export const HISTORY_ALL = 50;

/** The text a history row shows: hidden texts (another person's routing on a record you only see) show "—". */
export function historyText(r: RoutingHistoryRow): string | null {
  if (r.textHidden) return null;
  return r.response ?? r.reason ?? r.instructions;
}

/** Routing history section on a work item or task (07 W6): newest 10, then "show all"; an item can include its tasks. */
@Component({
  selector: 'lawms-routing-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, TranslatePipe, ...CHIPS, ...ROUTING_CHIPS],
  template: `
    @if (kind() === 'work_item') {
      <label class="inc"><input type="checkbox" [checked]="includeTasks()" (change)="toggleTasks($any($event.target).checked)" data-testid="history-include-tasks" />{{ 'inbox.history.includeTasks' | t }}</label>
    }
    @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    <ul class="list" data-testid="routing-history">
      @for (r of rows(); track r.id) {
        <li data-testid="history-row">
          <div class="line">
            <a class="ltr ref" [routerLink]="['/inbox', r.reference]">{{ r.reference }}</a>
            <lawms-rt-purpose [purpose]="r.purpose" /><lawms-rt-status [status]="r.status" />
            @if (r.subjectKind === 'task' && kind() === 'work_item') { <span class="muted ltr">{{ r.subjectReference }}</span> }
            <span class="muted when">{{ ago(r.createdAt) }}</span>
          </div>
          <div class="who"><lawms-wi-person [user]="r.from" [size]="22" /><span class="arrow">←</span><lawms-wi-person [user]="r.to" [size]="22" />
            @if (r.dueDate) { <lawms-wi-due [date]="r.dueDate" [overdue]="r.overdue" /> }</div>
          @if (text(r); as t) { <p class="txt">{{ t }}</p> }
          @else if (r.textHidden) { <p class="txt muted" [title]="'inbox.history.hidden' | t" data-testid="history-hidden">—</p> }
        </li>
      } @empty {
        @if (!loading()) { <li class="muted empty">{{ 'inbox.history.empty' | t }}</li> }
      }
    </ul>
    @if (total() > rows().length) {
      <button mat-button type="button" (click)="showAll()" data-testid="history-all">{{ 'inbox.history.showAll' | t: { n: total() } }}</button>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .inc { display: inline-flex; gap: 8px; align-items: center; font-size: 13.5px; color: var(--lawms-muted); }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .list li { padding: 10px 0; border-bottom: 1px solid var(--lawms-line); display: flex; flex-direction: column; gap: 6px; }
    .list li:last-child { border-bottom: 0; }
    .line, .who { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13.5px; }
    .ref { font-size: 13px; }
    .when { margin-inline-start: auto; font-size: 12.5px; }
    .arrow { color: var(--lawms-muted); }
    :host-context([dir='ltr']) .arrow { transform: scaleX(-1); }
    .txt { margin: 0; font-size: 13.5px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.6; }
    .muted { color: var(--lawms-muted); }
    .empty { border: 0 !important; }
  `,
})
export class RoutingHistoryComponent {
  readonly kind = input.required<SubjectKind>();
  readonly recordId = input.required<string>();
  readonly reloadKey = input(0);
  private readonly api = inject(InboxApi);
  private readonly auth = inject(AuthStore);
  private readonly language = inject(LanguageService);
  protected readonly rows = signal<RoutingHistoryRow[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly includeTasks = signal(false);
  private size = HISTORY_FIRST;

  constructor() {
    effect(() => {
      this.kind(); this.recordId(); this.reloadKey();
      untracked(() => void this.load());
    });
  }

  protected text(r: RoutingHistoryRow): string | null { return historyText(r); }
  protected ago(d: string): string { return formatRelative(d, this.language.lang()); }
  protected toggleTasks(on: boolean): void { this.includeTasks.set(on); void this.load(); }
  protected showAll(): void { this.size = HISTORY_ALL; void this.load(); }

  private async load(): Promise<void> {
    if (!this.auth.has(P.inbox.read)) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(this.api.history(this.kind(), this.recordId(), 1, this.size, this.includeTasks()));
      this.rows.set(r.items);
      this.total.set(r.totalCount);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}
