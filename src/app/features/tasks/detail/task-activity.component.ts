import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate, formatRelative, isolateLtr } from '../../../core/util/format';
import { UserReference } from '../../admin/admin.models';
import { ActivityItem } from '../../work-items/data/work-item.models';
import { personName } from '../../work-items/shared/chips';
import { TasksApi } from '../data/tasks.api';

const ICONS: Record<string, IconName> = {
  created: 'plus', scheduled: 'clock', released: 'play', release_failed: 'alert', details_changed: 'edit', status_changed: 'flag',
  assigned: 'user', reviewer_changed: 'eye', review_submitted: 'send', review_approved: 'check', changes_requested: 'undo',
  review_withdrawn: 'undo', deadline_changed: 'calendar', checklist_changed: 'checks', participants_changed: 'users', subtask_added: 'plus',
  update_posted: 'message', effort_changed: 'clock', series_changed: 'refresh', cancelled_by_item: 'ban', attachment_added: 'paperclip',
  attachment_renamed: 'edit', attachment_removed: 'trash', attachment_restored: 'undo', archived: 'archive', unarchived: 'archive',
  added_to_item_as_member: 'user', document_added: 'folder',
};

/** A task's history, newest first (09 §8). */
@Component({
  selector: 'lawms-task-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <ol class="tl">
      @for (a of items(); track a.id) {
        <li data-testid="task-activity-row">
          <span class="ic"><lawms-icon [name]="icon(a)" [size]="15" /></span>
          <div class="b"><div class="s">{{ sentence(a) }}</div>@if (reason(a); as r) { <div class="d">{{ r }}</div> }</div>
          <span class="when">{{ when(a.occurredAt) }}</span>
        </li>
      } @empty { @if (!loading()) { <li class="empty">{{ 'workItems.activity.empty' | t }}</li> } }
    </ol>
    @if (total() > items().length && !compact()) { <button mat-button type="button" (click)="more()">{{ 'workItems.loadMore' | t }}</button> }
  `,
  styles: `
    :host { display: block; }
    .tl { list-style: none; margin: 0; padding: 0; }
    .tl li { display: flex; gap: 10px; padding: 9px 0; font-size: 14px; border-bottom: 1px solid var(--lawms-line); }
    .tl li:last-child { border-bottom: 0; }
    .ic { flex: 0 0 28px; height: 28px; border-radius: 50%; background: var(--lawms-tint); color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; }
    .b { flex: 1; min-width: 0; } .s { line-height: 1.6; } .d { color: var(--lawms-muted); font-size: 13px; overflow-wrap: anywhere; }
    .when { color: var(--lawms-muted); font-size: 12.5px; white-space: nowrap; }
    .empty { color: var(--lawms-muted); justify-content: center; }
  `,
})
export class TaskActivityComponent {
  readonly taskId = input.required<string>();
  readonly people = input<UserReference[]>([]);
  readonly compact = input(false);
  readonly reloadKey = input(0);
  private readonly api = inject(TasksApi);
  private readonly language = inject(LanguageService);
  protected readonly items = signal<ActivityItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  private page = 1;

  constructor() {
    effect(() => { this.taskId(); this.reloadKey(); untracked(() => { this.page = 1; void this.load(); }); });
  }

  protected icon(a: ActivityItem): IconName { return ICONS[a.kind] ?? 'history'; }
  protected when(d: string): string { return formatRelative(d, this.language.lang()); }
  protected reason(a: ActivityItem): string | null { const r = a.data?.['reason'] ?? a.data?.['note']; return typeof r === 'string' && r ? r : null; }

  protected sentence(a: ActivityItem): string {
    const d = a.data ?? {};
    const actor = a.actor ? personName(this.language, a.actor) : this.language.t('workItems.activity.system');
    const params: Record<string, string> = { actor };
    let kind = a.kind;
    if (kind === 'status_changed' && d['approvedByDefault'] === true) kind = 'approved_by_default';
    if (kind === 'status_changed' && typeof d['to'] === 'string') params['to'] = this.language.t(`tasks.status.${d['to']}`);
    if (kind === 'deadline_changed') {
      if (typeof d['to'] === 'string') params['due'] = formatDate(`${d['to']}T00:00:00`, this.language.lang());
      else kind = 'deadline_removed';
    }
    if (kind === 'assigned') { if (d['toUserId']) params['who'] = this.nameOf(d['toUserId']); else kind = 'unassigned'; }
    if (kind === 'reviewer_changed') params['who'] = d['toUserId'] ? this.nameOf(d['toUserId']) : this.language.t('tasks.review.groupOnly');
    if (kind === 'checklist_changed') {
      const sub = ['ticked', 'unticked', 'added', 'removed', 'renamed'].find((k) => typeof d[k] === 'string');
      if (sub) { kind = `checklist_${sub}`; params['line'] = String(d[sub]); }
    }
    if (kind === 'update_posted' && typeof d['kind'] === 'string') params['kind'] = this.language.t(`workItems.updateKind.${d['kind']}`);
    if (kind === 'series_changed' && d['stopped']) kind = 'series_stopped';
    if (kind === 'subtask_added' && typeof d['reference'] === 'string') params['ref'] = d['reference'];
    if (kind === 'document_added') params['reference'] = isolateLtr(String(d['reference'] ?? ''));
    if (typeof d['name'] === 'string') params['name'] = d['name'];
    if (Array.isArray(d['files'])) params['name'] = (d['files'] as { name: string }[]).map((f) => f.name).join('، ');
    const key = `tasks.activity.${kind}`;
    return this.language.has(key) ? this.language.t(key, params) : `${actor} · ${a.kind}`;
  }

  private nameOf(id: unknown): string {
    if (typeof id !== 'string') return this.language.t('workItems.activity.someone');
    const u = this.people().find((p) => p.id === id);
    return u ? personName(this.language, u) : this.language.t('workItems.activity.someone');
  }

  protected async more(): Promise<void> { this.page++; await this.load(true); }

  private async load(append = false): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.activity(this.taskId(), this.page, this.compact() ? 4 : 30));
      this.items.set(append ? [...this.items(), ...r.items] : r.items);
      this.total.set(r.totalCount);
    } catch { /* the section stays empty */ } finally { this.loading.set(false); }
  }
}
