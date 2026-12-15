import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../../core/i18n/error-message';
import { LanguageService } from '../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../core/ui/icon.component';
import { formatRelative } from '../../../../core/util/format';
import { AvatarComponent } from '../../../../shared/avatar/avatar.component';
import { WorkItemsApi } from '../../data/work-items.api';
import { SectionSource } from '../../shared/section-source';
import { CommentItem, PersonOption } from '../../data/work-item.models';
import { personName } from '../../shared/chips';
import { insertMention, mentionQuery, mentionedIds } from './mentions';

/** Comments, oldest first, with "@" mentions of people who can open the item; edit / delete own (Q14). */
@Component({
  selector: 'lawms-wi-comments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatMenuModule, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    <ul class="list">
      @for (c of items(); track c.id) {
        <li data-testid="comment-row">
          <lawms-avatar [userId]="c.author?.id" [name]="name(c)" [gender]="c.author?.gender" [photoVersion]="c.author?.photoVersion" [size]="34" [decorative]="true" />
          <div class="b">
            <div class="h"><strong>{{ name(c) }}</strong><span class="when">{{ when(c.createdAt) }}@if (c.editedAt) { · {{ 'workItems.comments.edited' | t }}}</span>
              @if (!c.isDeleted && (c.canEdit || c.canDelete)) {
                <button mat-icon-button type="button" class="menu" [matMenuTriggerFor]="m" [attr.aria-label]="'common.actions' | t"><lawms-icon name="more" [size]="16" /></button>
                <mat-menu #m="matMenu">
                  @if (c.canEdit) { <button mat-menu-item type="button" (click)="startEdit(c)">{{ 'common.edit' | t }}</button> }
                  @if (c.canDelete) { <button mat-menu-item type="button" (click)="remove(c)">{{ 'common.delete' | t }}</button> }
                </mat-menu>
              }
            </div>
            @if (c.isDeleted) { <p class="deleted">{{ 'workItems.comments.deleted' | t }}</p> }
            @else if (editing() === c.id) {
              <textarea class="box" rows="3" maxlength="4000" [ngModel]="editText()" (ngModelChange)="editText.set($event)"></textarea>
              <div class="actions"><button mat-button type="button" (click)="editing.set(null)">{{ 'common.cancel' | t }}</button>
                <button mat-flat-button type="button" [disabled]="!editText().trim()" (click)="saveEdit(c)">{{ 'common.save' | t }}</button></div>
            } @else { <p>{{ c.body }}</p> }
          </div>
        </li>
      } @empty {
        @if (!loading()) { <li class="empty">{{ 'workItems.comments.empty' | t }}</li> }
      }
    </ul>
    @if (canComment()) {
      <div class="composer">
        <label class="visually-hidden" for="wi-comment">{{ 'workItems.comments.new' | t }}</label>
        <textarea #box id="wi-comment" class="box" rows="3" maxlength="4000" [placeholder]="'workItems.comments.placeholder' | t"
                  [ngModel]="text()" (ngModelChange)="onType($event)" (keydown)="onKey($event)" (click)="onType(text())" data-testid="comment-body"
                  role="combobox" [attr.aria-expanded]="suggestions().length > 0" aria-controls="wi-mentions" aria-autocomplete="list"></textarea>
        @if (suggestions().length) {
          <ul class="mentions" id="wi-mentions" role="listbox" data-testid="mention-list">
            @for (p of suggestions(); track p.user.id; let i = $index) {
              <li role="option" [attr.aria-selected]="i === active()" [class.on]="i === active()" (mousedown)="$event.preventDefault(); pick(p)">
                <lawms-avatar [userId]="p.user.id" [name]="pname(p)" [gender]="p.user.gender" [photoVersion]="p.user.photoVersion" [size]="24" [decorative]="true" />{{ pname(p) }}
              </li>
            }
          </ul>
        }
        <div class="actions">
          @if (error()) { <span class="err" role="alert">{{ error() }}</span> }
          <span class="hint">{{ 'workItems.comments.mentionHint' | t }}</span>
          <button mat-flat-button type="button" [disabled]="busy() || !text().trim()" (click)="send()" data-testid="comment-send"><lawms-icon name="send" [size]="16" class="gap" />{{ 'workItems.comments.send' | t }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .list { list-style: none; margin: 0; padding: 0; }
    .list li { display: flex; gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--lawms-line); }
    .b { flex: 1; min-width: 0; }
    .h { display: flex; align-items: center; gap: 8px; }
    .when { font-size: 12.5px; color: var(--lawms-muted); margin-inline-end: auto; }
    .menu { width: 32px; height: 32px; padding: 4px; }
    p { margin: 4px 0 0; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
    .deleted { color: var(--lawms-muted); font-style: italic; }
    .empty { color: var(--lawms-muted); padding: 18px 0; justify-content: center; }
    .composer { position: relative; padding-top: 12px; display: flex; flex-direction: column; gap: 8px; }
    .box { width: 100%; box-sizing: border-box; border: 1px solid #c9d3e3; border-radius: 14px; padding: 10px 12px; font: inherit; resize: vertical; }
    .actions { display: flex; justify-content: flex-end; align-items: center; gap: 10px; flex-wrap: wrap; }
    .hint { font-size: 12.5px; color: var(--lawms-muted); margin-inline-end: auto; }
    .err { color: var(--lawms-red-text); font-size: 13.5px; }
    .gap { margin-inline-end: 6px; }
    .mentions { position: absolute; bottom: calc(100% - 8px); inset-inline-start: 0; z-index: 3; list-style: none; margin: 0; padding: 6px; background: #fff; border-radius: 14px; box-shadow: 0 8px 24px rgba(20, 40, 90, 0.18); min-width: 240px; max-height: 240px; overflow: auto; }
    .mentions li { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; cursor: pointer; }
    .mentions li.on, .mentions li:hover { background: var(--lawms-tint); }
  `,
})
export class CommentsComponent {
  readonly itemId = input.required<string>();
  readonly canComment = input(false);

  /** Work item by default; tasks pass their own client (feature 06). */
  readonly source = input<SectionSource | null>(null);
  private readonly workItems = inject(WorkItemsApi);
  private get api(): SectionSource { return this.source() ?? this.workItems; }
  private readonly language = inject(LanguageService);
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  protected readonly items = signal<CommentItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly suggestions = signal<PersonOption[]>([]);
  protected readonly active = signal(0);
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  private readonly picked = new Map<string, string>();
  private mention: { start: number; query: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => { this.itemId(); untracked(() => void this.load()); });
  }

  protected name(c: CommentItem): string { return personName(this.language, c.author); }
  protected pname(p: PersonOption): string { return personName(this.language, p.user); }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected onType(value: string): void {
    this.text.set(value);
    const caret = this.box()?.nativeElement.selectionStart ?? value.length;
    this.mention = mentionQuery(value, caret);
    if (this.timer) clearTimeout(this.timer);
    if (!this.mention) { this.suggestions.set([]); return; }
    const q = this.mention.query;
    this.timer = setTimeout(async () => {
      try {
        const people = await firstValueFrom(this.api.mentionable(this.itemId(), q));
        this.suggestions.set(people.slice(0, 8));
        this.active.set(0);
      } catch {
        this.suggestions.set([]);
      }
    }, 200);
  }

  protected onKey(e: KeyboardEvent): void {
    const list = this.suggestions();
    if (!list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.active.set((this.active() + 1) % list.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.active.set((this.active() - 1 + list.length) % list.length); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); this.pick(list[this.active()]); }
    else if (e.key === 'Escape') { this.suggestions.set([]); }
  }

  protected pick(p: PersonOption): void {
    const el = this.box()?.nativeElement;
    if (!this.mention || !el) return;
    const name = this.pname(p);
    const r = insertMention(this.text(), this.mention.start, el.selectionStart ?? this.text().length, name);
    this.picked.set(p.user.id, name);
    this.text.set(r.text);
    this.suggestions.set([]);
    this.mention = null;
    queueMicrotask(() => { el.focus(); el.setSelectionRange(r.caret, r.caret); });
  }

  protected async send(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const body = this.text().trim();
      const c = await firstValueFrom(this.api.addComment(this.itemId(), body, mentionedIds(body, this.picked)));
      this.items.update((l) => [...l, c]);
      this.text.set('');
      this.picked.clear();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  protected startEdit(c: CommentItem): void {
    this.editing.set(c.id);
    this.editText.set(c.body ?? '');
    for (const m of c.mentions) this.picked.set(m.id, personName(this.language, m));
  }

  protected async saveEdit(c: CommentItem): Promise<void> {
    try {
      const body = this.editText().trim();
      const updated = await firstValueFrom(this.api.editComment(this.itemId(), c.id, body, mentionedIds(body, this.picked)));
      this.items.update((l) => l.map((x) => (x.id === c.id ? updated : x)));
      this.editing.set(null);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected async remove(c: CommentItem): Promise<void> {
    try {
      await firstValueFrom(this.api.deleteComment(this.itemId(), c.id));
      this.items.update((l) => l.map((x) => (x.id === c.id ? { ...x, isDeleted: true, body: null, canEdit: false, canDelete: false } : x)));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.items.set((await firstValueFrom(this.api.comments(this.itemId(), 1, 100))).items);
    } catch {
      /* the detail shows the error */
    } finally {
      this.loading.set(false);
    }
  }
}
