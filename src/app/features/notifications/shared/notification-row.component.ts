import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { categoryIcon } from '../../../core/notifications/notification-links';
import { NotificationItem } from '../../../core/notifications/notifications.models';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime, formatRelative } from '../../../core/util/format';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';

/**
 * One notification. The whole row is a button that opens what it is about (and marks it read).
 * "large" adds the category label and, with tools, mark read / unread and delete buttons.
 */
@Component({
  selector: 'lawms-notification-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, AvatarComponent, TranslatePipe, MatTooltipModule],
  host: { class: 'lawms-notification-row', '[class.unread]': '!item().isRead', '[class.large]': 'variant() === "large"', '[class.selected]': 'selected()',
    '[attr.data-type]': 'item().type', '[attr.data-read]': 'item().isRead' },
  template: `
    <button type="button" class="hit" (click)="opened.emit(item())" data-testid="notification" [attr.aria-current]="selected() ? 'true' : null">
      @if (item().actor; as a) {
        <lawms-avatar [userId]="a.id" [name]="name()" [gender]="a.gender" [photoVersion]="a.photoVersion" [size]="variant() === 'large' ? 40 : 36" [decorative]="true" />
      } @else {
        <span class="cat" [attr.data-category]="item().category"><lawms-icon [name]="icon()" [size]="18" /></span>
      }
      <span class="text">
        <span class="title">{{ item().title }}
          @if (variant() === 'large') { <span class="cat-label" [attr.data-category]="item().category">{{ 'notifications.categories.' + item().category | t }}</span> }
        </span>
        @if (item().body) { <span class="body">{{ item().body }}</span> }
        <time class="when" [attr.datetime]="item().createdAtUtc" [title]="exact()">{{ when() }}</time>
      </span>
      @if (!item().isRead) { <span class="dot" role="img" [attr.aria-label]="'notifications.unreadDot' | t"></span> }
    </button>
    @if (tools()) {
      <span class="tools">
        <button type="button" class="tool" (click)="toggleRead.emit(item())" [matTooltip]="(item().isRead ? 'notifications.markUnread' : 'notifications.markRead') | t"
          [attr.aria-label]="(item().isRead ? 'notifications.markUnread' : 'notifications.markRead') | t" data-testid="toggle-read">
          <lawms-icon [name]="item().isRead ? 'mail' : 'check'" [size]="17" />
        </button>
        <button type="button" class="tool" (click)="removed.emit(item())" [matTooltip]="'common.delete' | t" [attr.aria-label]="'common.delete' | t" data-testid="delete-notification">
          <lawms-icon name="trash" [size]="17" />
        </button>
      </span>
    }
  `,
  styles: `
    :host { display: flex; align-items: flex-start; border-bottom: 1px solid var(--lawms-line); background: #fff; }
    :host(.unread) { background: #f6f9fe; }
    :host(.selected) { background: var(--lawms-tint); box-shadow: inset 4px 0 0 var(--lawms-navy); }
    :host-context([dir=rtl]):host(.selected) { box-shadow: inset -4px 0 0 var(--lawms-navy); }
    .hit { all: unset; box-sizing: border-box; flex: 1; min-width: 0; display: flex; gap: 12px; align-items: flex-start; padding: 12px 16px; cursor: pointer; color: var(--lawms-ink); }
    :host(.large) .hit { padding: 16px 18px; gap: 14px; }
    .hit:focus-visible { outline: 3px solid var(--lawms-sky); outline-offset: -3px; }
    .hit:hover .title { text-decoration: underline; }
    .cat { width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; background: var(--lawms-tint); color: var(--lawms-navy); }
    :host(.large) .cat { width: 40px; height: 40px; }
    .cat[data-category=account_security] { background: #e6eefa; color: #264089; }
    .cat[data-category=access] { background: #efe9fe; color: #5b36c9; }
    .cat[data-category=availability] { background: #e3f5ea; color: #11693a; }
    .cat[data-category=audit] { background: #feebdb; color: #8a4300; }
    .cat[data-category=action_required] { background: #fdecea; color: #b3261e; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { font-size: 14.5px; font-weight: 500; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    :host(.unread) .title { font-weight: 700; }
    :host(.large) .title { font-size: 15.5px; }
    .body { font-size: 13px; color: var(--lawms-muted); line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    :host(.large) .body { font-size: 14px; -webkit-line-clamp: 3; }
    .when { font-size: 12px; color: var(--lawms-muted); }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--lawms-orange); flex: 0 0 auto; margin-top: 6px; }
    .cat-label { font-size: 11.5px; font-weight: 500; padding: 1px 8px; border-radius: 999px; background: var(--lawms-tint); color: var(--lawms-navy); }
    .cat-label[data-category=access] { background: #efe9fe; color: #5b36c9; }
    .cat-label[data-category=availability] { background: #e3f5ea; color: #11693a; }
    .cat-label[data-category=audit] { background: #feebdb; color: #8a4300; }
    .cat-label[data-category=action_required] { background: #fdecea; color: #b3261e; }
    .tools { display: flex; gap: 2px; padding: 14px 10px 0 0; }
    :host-context([dir=rtl]) .tools { padding: 14px 0 0 10px; }
    .tool { all: unset; width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; color: var(--lawms-navy); cursor: pointer; }
    .tool:hover { background: var(--lawms-tint); }
    .tool:focus-visible { outline: 3px solid var(--lawms-sky); }
  `,
})
export class NotificationRowComponent {
  private readonly language = inject(LanguageService);
  readonly item = input.required<NotificationItem>();
  readonly variant = input<'compact' | 'large'>('compact');
  readonly tools = input(false);
  readonly selected = input(false);
  readonly opened = output<NotificationItem>();
  readonly toggleRead = output<NotificationItem>();
  readonly removed = output<NotificationItem>();

  protected readonly icon = computed(() => categoryIcon(this.item().category));
  protected readonly name = computed(() => {
    const a = this.item().actor;
    return a ? this.language.pick(a.fullNameAr, a.fullNameEn) : '';
  });
  protected readonly when = computed(() => formatRelative(this.item().createdAtUtc, this.language.lang()));
  protected readonly exact = computed(() => formatDateTime(this.item().createdAtUtc, this.language.lang()));
}
