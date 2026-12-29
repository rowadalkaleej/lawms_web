import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../core/ui/icon.component';
import { IconName } from '../../../../core/ui/icons';
import { formatDate, formatRelative, isolateLtr } from '../../../../core/util/format';
import { UserReference } from '../../../admin/admin.models';
import { WorkItemsApi } from '../../data/work-items.api';
import { ActivityItem } from '../../data/work-item.models';
import { personName } from '../../shared/chips';

const ICONS: Record<string, IconName> = {
  created: 'plus', details_changed: 'edit', status_changed: 'flag', closure_requested: 'send', closure_approved: 'check',
  closure_rejected: 'x', closure_withdrawn: 'undo', ownership_transferred: 'transfer', people_added: 'user', people_removed: 'user',
  confidentiality_changed: 'lock', update_posted: 'message', update_requested: 'bell', attachment_added: 'paperclip',
  document_added: 'folder', attachment_renamed: 'edit', attachment_removed: 'trash', attachment_restored: 'undo', archived: 'archive', unarchived: 'archive',
};

/** The item's history, newest first, "old → new" per field (06-frontend §3). */
@Component({
  selector: 'lawms-wi-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <ol class="tl">
      @for (a of items(); track a.id) {
        <li data-testid="activity-row">
          <span class="ic"><lawms-icon [name]="icon(a)" [size]="15" /></span>
          <div class="b">
            <div class="s">{{ sentence(a) }}</div>
            @for (line of details(a); track $index) { <div class="d">{{ line }}</div> }
          </div>
          <span class="when">{{ when(a.occurredAt) }}</span>
        </li>
      } @empty {
        @if (!loading()) { <li class="empty">{{ 'workItems.activity.empty' | t }}</li> }
      }
    </ol>
    @if (total() > items().length && !compact()) { <button mat-button type="button" (click)="more()">{{ 'workItems.loadMore' | t }}</button> }
  `,
  styles: `
    :host { display: block; }
    .tl { list-style: none; margin: 0; padding: 0; }
    .tl li { display: flex; gap: 10px; padding: 9px 0; font-size: 14px; border-bottom: 1px solid var(--lawms-line); }
    .tl li:last-child { border-bottom: 0; }
    .ic { flex: 0 0 28px; height: 28px; border-radius: 50%; background: var(--lawms-tint); color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; }
    .b { flex: 1; min-width: 0; }
    .s { line-height: 1.6; }
    .d { color: var(--lawms-muted); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .when { color: var(--lawms-muted); font-size: 12.5px; white-space: nowrap; }
    .empty { color: var(--lawms-muted); justify-content: center; }
  `,
})
export class ActivityComponent {
  readonly itemId = input.required<string>();
  /** People known on the item, to name the ids in the history. */
  readonly people = input<UserReference[]>([]);
  /** Panel: the last few rows only. */
  readonly compact = input(false);
  readonly reloadKey = input(0);

  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  protected readonly items = signal<ActivityItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  private page = 1;

  constructor() {
    effect(() => { this.itemId(); this.reloadKey(); untracked(() => void this.load(1)); });
  }

  protected icon(a: ActivityItem): IconName { return ICONS[a.kind] ?? 'history'; }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected sentence(a: ActivityItem): string {
    const actor = a.actor ? personName(this.language, a.actor) : this.language.t('workItems.activity.system');
    const d = a.data ?? {};
    const params: Record<string, string> = { actor };
    if (a.kind === 'status_changed') params['to'] = this.language.t(`workItems.status.${String(d['to'])}`);
    if (a.kind === 'confidentiality_changed') params['to'] = this.language.t(`workItems.level.${String(d['to'])}`);
    if (a.kind === 'update_posted') params['kind'] = this.language.t(`workItems.updateKind.${String(d['kind'])}`);
    if (a.kind === 'ownership_transferred') params['to'] = this.nameOf(d['toUserId']);
    if (a.kind === 'people_added') params['names'] = ((d['people'] as { userId: string }[] | undefined) ?? []).map((p) => this.nameOf(p.userId)).join('، ');
    if (a.kind === 'people_removed') params['names'] = ((d['userIds'] as string[] | undefined) ?? []).map((id) => this.nameOf(id)).join('، ');
    if (a.kind === 'attachment_added') params['names'] = ((d['files'] as { name: string }[] | undefined) ?? []).map((f) => f.name).join('، ');
    if (a.kind === 'attachment_removed' || a.kind === 'attachment_restored') params['names'] = String(d['name'] ?? '');
    if (a.kind === 'attachment_renamed') params['names'] = `${String(d['from'] ?? '')} → ${String(d['to'] ?? '')}`;
    if (a.kind === 'tasks_cancelled') params['names'] = ((d['references'] as string[] | undefined) ?? []).join('، ');
    if (a.kind === 'document_added') params['reference'] = isolateLtr(String(d['reference'] ?? ''));
    const key = `workItems.activity.kind.${a.kind}`;
    return this.language.has(key) ? this.language.t(key, params) : `${actor} · ${a.kind}`;
  }

  protected details(a: ActivityItem): string[] {
    const d = a.data ?? {};
    const out: string[] = [];
    if (a.kind === 'details_changed') {
      for (const f of d.fields ?? []) {
        const label = this.language.t(`workItems.fields.${f.name === 'categoryId' ? 'category' : f.name}`);
        if (f.name === 'description' || f.name === 'categoryId' || !('old' in f)) { out.push(this.language.t('workItems.activity.fieldChanged', { field: label })); continue; }
        out.push(`${label}: ${this.value(f.name, f.old)} → ${this.value(f.name, f.new)}`);
      }
    }
    for (const key of ['reason', 'outcome', 'exceptionReason', 'note']) {
      const v = d[key];
      if (typeof v === 'string' && v) out.push(`${this.language.t(`workItems.activity.${key}`)}: ${v}`);
    }
    return out;
  }

  protected more(): void { void this.load(this.page + 1); }

  private value(field: string, v: unknown): string {
    if (v === null || v === undefined) return '—';
    if (field === 'priority') return this.language.t(`workItems.priority.${String(v)}`);
    if (field === 'startDate' || field === 'dueDate') return formatDate(`${String(v)}T00:00:00`, this.language.lang());
    return String(v);
  }

  private nameOf(id: unknown): string {
    const u = this.people().find((p) => p.id === id);
    return u ? personName(this.language, u) : this.language.t('workItems.activity.someone');
  }

  private async load(page: number): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.activity(this.itemId(), page, this.compact() ? 3 : 30));
      this.page = page;
      this.items.update((l) => (page === 1 ? r.items : [...l, ...r.items]));
      this.total.set(r.totalCount);
    } catch {
      /* the detail shows the error */
    } finally {
      this.loading.set(false);
    }
  }
}
