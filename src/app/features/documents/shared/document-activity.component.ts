import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatRelative } from '../../../core/util/format';
import { personName } from '../../work-items/shared/chips';
import { ActivityItem } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';

const ICONS: Record<string, IconName> = {
  added: 'plus', details_changed: 'edit', version_added: 'upload', version_withdrawn: 'ban', approved: 'check', approval_removed: 'undo', linked: 'briefcase',
  hold_placed: 'lock', hold_released: 'unlock', people_changed: 'users', level_changed: 'shield', sent: 'send', archived: 'archive', unarchived: 'undo',
};
const PAGE = 10;

/** The document's history, newest first (03-design §12): who did what, with the reason. */
@Component({
  selector: 'lawms-document-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <ol class="tl" data-testid="document-activity">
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
    .tl li { display: flex; gap: 10px; padding: 9px 0; font-size: 14px; border-bottom: 1px solid var(--lawms-line); } .tl li:last-child { border-bottom: 0; }
    .ic { flex: 0 0 28px; height: 28px; border-radius: 50%; background: var(--lawms-tint); color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; }
    .b { flex: 1; min-width: 0; } .s { line-height: 1.6; overflow-wrap: anywhere; }
    .d { color: var(--lawms-muted); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    .when { color: var(--lawms-muted); font-size: 12.5px; white-space: nowrap; }
  `,
})
export class DocumentActivityComponent {
  readonly documentId = input.required<string>();
  readonly reloadKey = input(0);
  private readonly api = inject(DocumentsApi);
  private readonly language = inject(LanguageService);
  protected readonly items = signal<ActivityItem[]>([]);
  protected readonly total = signal(0);
  protected page = 1;

  constructor() { effect(() => { this.documentId(); this.reloadKey(); untracked(() => void this.load(1)); }); }

  protected icon(a: ActivityItem): IconName { return ICONS[a.kind] ?? 'history'; }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected sentence(a: ActivityItem): string {
    const d = a.data ?? {};
    const actor = a.actor ? personName(this.language, a.actor) : this.language.t('workItems.activity.system');
    const params: Record<string, string> = { actor, n: typeof d['number'] === 'number' ? String(d['number']) : '' };
    if (a.kind === 'level_changed') params['to'] = this.language.t(`workItems.level.${String(d['to'])}`);
    if (a.kind === 'linked') params['kind'] = this.language.t(`documents.linkKind.${String(d['kind'])}`);
    const key = `documents.activity.${a.kind === 'approved' && d['byDefault'] === true ? 'approved_by_default' : a.kind}`;
    return this.language.has(key) ? this.language.t(key, params) : `${actor} · ${a.kind}`;
  }

  protected details(a: ActivityItem): string[] {
    const d = a.data ?? {};
    const out: string[] = [];
    if (a.kind === 'details_changed') {
      const fields = (d.fields ?? []) as unknown as string[];   // names only: a restricted title is not kept in the history
      if (fields.length) out.push(fields.map((f) => this.language.t(`documents.fields.${f}`)).join('، '));
    }
    if (a.kind === 'people_changed') {
      for (const key of ['added', 'removed'] as const) {
        const people = (d[key] ?? []) as { nameEn: string; nameAr: string }[];
        if (people.length) out.push(this.language.t(`documents.activity.people_${key}`, { names: people.map((p) => this.language.pick(p.nameAr, p.nameEn)).join('، ') }));
      }
    }
    if (typeof d.reason === 'string' && d.reason) out.push(`${this.language.t('workItems.activity.reason')}: ${d.reason}`);
    return out;
  }

  protected async load(page: number): Promise<void> {
    const id = this.documentId();
    try {
      const r = await firstValueFrom(this.api.activity(id, page, PAGE));
      if (id !== this.documentId()) return;
      this.page = page;
      this.items.update((l) => (page === 1 ? r.items : [...l, ...r.items]));
      this.total.set(r.totalCount);
    } catch {
      /* the document's page shows the error */
    }
  }
}
