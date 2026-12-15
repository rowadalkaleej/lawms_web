import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { safeLink } from '../../../core/notifications/notification-links';
import { PendingAction } from '../../../core/notifications/notifications.models';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate, formatDuration } from '../../../core/util/format';

/**
 * Items waiting for the user's action (09 §9), shown three ways:
 * "block" — the red block at the top of the bell; "rows" — the page tab; "cards" — the phone tab (design C).
 * A click opens the item itself (owner, 2026-12-15: the notification takes you to the action).
 * With selectable, a click selects instead (foldable two-pane view) and "Open" opens it.
 */
@Component({
  selector: 'lawms-action-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  host: { '[class]': '"lawms-action-list " + variant()' },
  template: `
    @if (variant() === 'block') {
      <div class="head"><lawms-icon name="flag" [size]="17" />{{ 'notifications.actionRequiredCount' | t: { n: actions().length } }}
        <button type="button" class="all" (click)="seeAll.emit()" data-testid="actions-see-all">{{ 'notifications.seeAll' | t }}</button></div>
    }
    <ul [attr.aria-label]="'notifications.categories.action_required' | t">
      @for (a of actions(); track a.id) {
        <li [attr.data-priority]="a.priority" [class.selected]="selectedId() === a.id">
          <button type="button" class="hit" (click)="click(a)" data-testid="action-item" [attr.aria-current]="selectedId() === a.id ? 'true' : null">
            <span class="pri" [attr.data-priority]="a.priority">{{ 'notifications.priority.' + a.priority | t }}</span>
            <span class="text">
              <span class="title">{{ a.title }}</span>
              <span class="meta">{{ a.reference }} · {{ 'notifications.waiting' | t: { time: waiting(a) } }}@if (a.dueDate) { · {{ 'notifications.due' | t: { date: due(a) } }} }</span>
            </span>
            @if (a.escalated) { <span class="esc"><lawms-icon name="escalate" [size]="13" />{{ 'notifications.escalated' | t }}</span> }
            @if (variant() === 'rows' && !selectable()) { <span class="open">{{ 'notifications.open' | t }}<lawms-icon name="arrow" [size]="15" /></span> }
          </button>
          @if (variant() === 'cards') {
            <button type="button" class="take" (click)="go(a)" data-testid="action-open">{{ 'notifications.takeAction' | t }}</button>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: block; }
    ul { list-style: none; margin: 0; padding: 0; }
    .hit { all: unset; box-sizing: border-box; width: 100%; display: flex; gap: 10px; align-items: center; cursor: pointer; color: var(--lawms-ink); }
    .hit:focus-visible, .take:focus-visible { outline: 3px solid var(--lawms-sky); outline-offset: 2px; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-size: 14px; font-weight: 500; }
    .meta { font-size: 12.5px; color: var(--lawms-muted); }
    .pri { flex: 0 0 auto; font-size: 12px; font-weight: 700; padding: 2px 9px; border-radius: 999px; }
    .pri[data-priority=urgent] { background: #fdecea; color: #b3261e; }
    .pri[data-priority=high] { background: #feebdb; color: #8a4300; }
    .pri[data-priority=medium] { background: var(--lawms-tint); color: var(--lawms-navy); }
    .pri[data-priority=low] { background: #eef1f6; color: var(--lawms-muted); }
    .esc { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 3px; font-size: 11.5px; font-weight: 500; padding: 2px 8px; border-radius: 999px; background: #b3261e; color: #fff; }
    :host-context([dir=ltr]) .open lawms-icon { transform: scaleX(-1); }
    .open { display: inline-flex; align-items: center; gap: 4px; font-size: 13.5px; color: var(--lawms-navy); font-weight: 500; padding: 6px 12px; border-radius: 10px; border: 1px solid #b8c4dd; }

    /* bell block */
    :host(.block) { margin: 10px 12px; padding: 10px 14px 2px; border-radius: 16px; background: #fff7f6; border: 1px solid #f6c9c4; }
    :host(.block) .head { display: flex; align-items: center; gap: 8px; color: #b3261e; font-weight: 700; font-size: 14.5px; }
    :host(.block) .all { all: unset; cursor: pointer; text-decoration: underline; margin-inline-start: auto; font-size: 13px; font-weight: 500; color: #b3261e; }
    :host(.block) li { border-top: 1px solid #f6c9c4; margin-top: 8px; }
    :host(.block) .hit { padding: 8px 0; }
    :host(.block) .title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* page rows */
    :host(.rows) li { border-bottom: 1px solid var(--lawms-line); }
    :host(.rows) .hit { padding: 14px 18px; }
    :host(.rows) li.selected { background: var(--lawms-tint); }
    :host(.rows) .title { font-size: 15px; }

    /* phone cards (design C) */
    :host(.cards) ul { display: flex; flex-direction: column; gap: 10px; }
    :host(.cards) li { padding: 14px; border-radius: 18px; background: #fff; box-shadow: var(--lawms-shadow); border-inline-start: 4px solid var(--lawms-orange); }
    :host(.cards) li[data-priority=urgent] { border-inline-start-color: #b3261e; }
    :host(.cards) .hit { flex-wrap: wrap; }
    :host(.cards) .text { flex-basis: 100%; order: 3; margin-top: 6px; }
    :host(.cards) .title { font-size: 15.5px; font-weight: 700; }
    :host(.cards) .meta { font-size: 13px; }
    .take { all: unset; box-sizing: border-box; display: flex; justify-content: center; align-items: center; width: 100%; height: 44px; margin-top: 10px;
      border-radius: 12px; background: var(--lawms-navy); color: #fff; font-weight: 500; cursor: pointer; }
  `,
})
export class ActionListComponent {
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  readonly actions = input.required<PendingAction[]>();
  readonly variant = input<'block' | 'rows' | 'cards'>('rows');
  readonly selectable = input(false);
  readonly selectedId = input<string | null>(null);
  readonly selected = output<PendingAction>();
  readonly seeAll = output<void>();
  /** Fires before navigating, so a menu can close. */
  readonly navigated = output<PendingAction>();

  protected click(a: PendingAction): void {
    if (this.selectable()) this.selected.emit(a);
    else this.go(a);
  }

  protected go(a: PendingAction): void {
    const link = safeLink(a.link);
    this.navigated.emit(a);
    if (link) void this.router.navigateByUrl(link);
  }

  protected waiting(a: PendingAction): string { return formatDuration(a.waitingMinutes, this.language.lang()); }
  protected due(a: PendingAction): string { return formatDate(a.dueDate, this.language.lang()); }
}
