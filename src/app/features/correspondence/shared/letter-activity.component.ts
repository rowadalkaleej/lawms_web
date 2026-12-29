import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate, formatRelative } from '../../../core/util/format';
import { UserReference } from '../../admin/admin.models';
import { ActivityItem } from '../../work-items/data/work-item.models';
import { personName } from '../../work-items/shared/chips';
import { CorrespondenceApi } from '../data/correspondence.api';

const ICONS: Record<string, IconName> = {
  registered: 'mail', details_changed: 'edit', started: 'play', replied: 'undo', submitted: 'send', approved: 'check', returned: 'undo', recalled: 'undo',
  sent: 'send', answered: 'checks', closed: 'check', reopened: 'undo', cancelled: 'ban', responsible_changed: 'transfer', deadline_changed: 'clock',
  linked: 'briefcase', attachment_added: 'paperclip', attachment_renamed: 'edit', attachment_removed: 'trash', attachment_restored: 'undo', follow_up_created: 'tasks',
  document_added: 'folder', archived: 'archive', unarchived: 'archive', routing_sent: 'inbox', routing_completed: 'inbox', routing_returned: 'inbox', routing_cancelled: 'inbox',
};
const PAGE = 10;

/** Keeps a reference on one line and left to right inside an Arabic sentence (word joiners after the hyphens, a left-to-right isolate around it). */
const unbroken = (reference: string) => `\u2066${reference.replace(/-/g, '-\u2060')}\u2069`;

/** The letter's history, newest first: who did what, with the reason or note and "old → new" per changed field. */
@Component({
  selector: 'lawms-letter-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <ol class="tl" data-testid="letter-activity">
      @for (a of items(); track a.id) {
        <li data-testid="activity-row" [attr.data-kind]="a.kind">
          <span class="ic"><lawms-icon [name]="icon(a)" [size]="15" /></span>
          <div class="b"><div class="s">{{ sentence(a) }}</div>@for (line of details(a); track $index) { <div class="d">{{ line }}</div> }</div>
          <span class="when">{{ when(a.occurredAt) }}</span>
        </li>
      }
    </ol>
    @if (total() > items().length) { <button mat-button type="button" (click)="load(page + 1)">{{ 'workItems.loadMore' | t }}</button> }
  `,
  styles: `
    :host { display: block; }
    .tl { list-style: none; margin: 0; padding: 0; }
    .tl li { display: flex; gap: 10px; padding: 9px 0; font-size: 14px; border-bottom: 1px solid var(--lawms-line); }
    .tl li:last-child { border-bottom: 0; }
    .ic { flex: 0 0 28px; height: 28px; border-radius: 50%; background: var(--lawms-tint); color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; }
    .b { flex: 1; min-width: 0; } .s { line-height: 1.6; overflow-wrap: anywhere; }
    .d { color: var(--lawms-muted); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .when { color: var(--lawms-muted); font-size: 12.5px; white-space: nowrap; }
  `,
})
export class LetterActivityComponent {
  readonly letterId = input.required<string>();
  /** People known on the letter, to name the ids in the history. */
  readonly people = input<UserReference[]>([]);
  readonly reloadKey = input(0);
  private readonly api = inject(CorrespondenceApi);
  private readonly language = inject(LanguageService);
  protected readonly items = signal<ActivityItem[]>([]);
  protected readonly total = signal(0);
  protected page = 1;

  constructor() { effect(() => { this.letterId(); this.reloadKey(); untracked(() => void this.load(1)); }); }

  protected icon(a: ActivityItem): IconName { return ICONS[a.kind] ?? 'history'; }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected sentence(a: ActivityItem): string {
    const d = a.data ?? {};
    const text = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : '');
    const params: Record<string, string> = {
      actor: a.actor ? personName(this.language, a.actor) : this.language.t('workItems.activity.system'),
      reference: (text('reference') ? [text('reference')] : text('task') ? [text('task')] : text('workItem') ? [text('workItem')] : (d['references'] as string[] | undefined) ?? [])
        .map(unbroken).join('، '),
      names: a.kind === 'attachment_added' ? ((d['files'] as { name: string }[] | undefined) ?? []).map((f) => f.name).join('، ') : text('name'),
      person: this.nameOf(a.kind === 'submitted' ? d['approver'] : d['to']),
      to: a.kind === 'deadline_changed' ? (text('to') ? this.date(text('to')) : this.language.t('correspondence.activity.noReply')) : '',
      date: text('sentOn') ? this.date(text('sentOn')) : '',
    };
    const kind = a.kind === 'approved' && d['byDefault'] === true ? 'approved_by_default' : a.kind;
    return this.language.t(`correspondence.activity.${kind}`, params);
  }

  protected details(a: ActivityItem): string[] {
    const d = a.data ?? {};
    const out: string[] = [];
    for (const f of (a.kind === 'details_changed' && d.fields) || []) {
      const label = this.language.t(`correspondence.fields.${f.name}`);
      out.push('old' in f || 'new' in f ? `${label}: ${this.value(f.name, f.old)} → ${this.value(f.name, f.new)}` : this.language.t('workItems.activity.fieldChanged', { field: label }));
    }
    if (a.kind === 'closed' && d['withoutReply'] === true) out.push(this.language.t('correspondence.activity.withoutReply'));
    if (a.kind === 'sent' && typeof d['answers'] === 'string') out.push(this.language.t('correspondence.activity.finalAnswer', { reference: d['answers'] }));
    for (const key of ['reason', 'note']) {
      const v = d[key];
      if (typeof v === 'string' && v) out.push(`${this.language.t(`workItems.activity.${key}`)}: ${v}`);
    }
    return out;
  }

  private date(d: string): string { return formatDate(`${d}T00:00:00`, this.language.lang()); }
  private value(field: string, v: unknown): string { return v === null || v === undefined || v === '' ? '—' : field === 'letterDate' ? this.date(String(v)) : String(v); }
  private nameOf(id: unknown): string {
    const u = this.people().find((p) => p.id === id);
    return u ? personName(this.language, u) : this.language.t('workItems.activity.someone');
  }

  protected async load(page: number): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.activity(this.letterId(), page, PAGE));
      this.page = page;
      this.items.update((l) => (page === 1 ? r.items : [...l, ...r.items]));
      this.total.set(r.totalCount);
    } catch {
      /* the letter page shows the error */
    }
  }
}
