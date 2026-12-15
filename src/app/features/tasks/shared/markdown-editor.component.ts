import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, model, signal, untracked, viewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { renderMarkdown } from '../../work-items/dialogs/preview.dialog';
import { MdCommand, applyMarkdown } from './markdown';

const TOOLS: { cmd: MdCommand; label: string; glyph: string }[] = [
  { cmd: 'bold', label: 'tasks.md.bold', glyph: 'B' },
  { cmd: 'italic', label: 'tasks.md.italic', glyph: 'I' },
  { cmd: 'heading', label: 'tasks.md.heading', glyph: 'H' },
  { cmd: 'bullets', label: 'tasks.md.bullets', glyph: '•' },
  { cmd: 'numbers', label: 'tasks.md.numbers', glyph: '1.' },
  { cmd: 'quote', label: 'tasks.md.quote', glyph: '❝' },
  { cmd: 'code', label: 'tasks.md.code', glyph: '</>' },
  { cmd: 'link', label: 'tasks.md.link', glyph: '🔗' },
];

/**
 * Markdown description editor (owner's ask on design row 6, "like Jira task creation"): a toolbar that writes
 * Markdown, keyboard shortcuts (Ctrl/Cmd+B, I, K), and Write / Preview tabs. The preview uses the same safe
 * renderer as Markdown files (raw HTML escaped, DOMPurify).
 */
@Component({
  selector: 'lawms-md-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div class="ed" [class.focus]="focused()">
      <div class="bar">
        <span class="lbl" [id]="id + '-l'">{{ label() | t }}@if (!required()) { <small>({{ 'common.optional' | t }})</small> }</span>
        <div class="modes" role="tablist">
          <button type="button" role="tab" [attr.aria-selected]="!preview()" [class.on]="!preview()" (click)="preview.set(false)" data-testid="md-write">{{ 'tasks.md.write' | t }}</button>
          <button type="button" role="tab" [attr.aria-selected]="preview()" [class.on]="preview()" (click)="showPreview()" data-testid="md-preview">{{ 'tasks.md.preview' | t }}</button>
        </div>
      </div>
      @if (!preview()) {
        <div class="tools" role="toolbar" [attr.aria-label]="'tasks.md.toolbar' | t">
          @for (t of TOOLS; track t.cmd) {
            <button type="button" class="tool" [class.b]="t.cmd === 'bold'" [class.i]="t.cmd === 'italic'" (mousedown)="$event.preventDefault()" (click)="run(t.cmd)"
              [attr.aria-label]="t.label | t" [title]="t.label | t" [attr.data-testid]="'md-' + t.cmd">{{ t.glyph }}</button>
          }
        </div>
        <textarea #area [attr.aria-labelledby]="id + '-l'" [rows]="rows()" [attr.maxlength]="max()" [value]="value()" (input)="value.set($any($event.target).value)"
          (keydown)="keys($event)" (focus)="focused.set(true)" (blur)="focused.set(false)" [placeholder]="placeholder() | t" data-testid="md-input"></textarea>
        <div class="foot"><span>{{ 'tasks.md.hint' | t }}</span><span class="ltr">{{ value().length }}/{{ max() }}</span></div>
      } @else {
        <div class="pv lawms-md" data-testid="md-rendered" [innerHTML]="html()"></div>
        @if (!value().trim()) { <p class="empty">{{ 'tasks.md.nothing' | t }}</p> }
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .ed { border: 1px solid #b8c4dd; border-radius: 12px; background: #fff; overflow: hidden; }
    .ed.focus { border-color: var(--lawms-navy); box-shadow: 0 0 0 1px var(--lawms-navy); }
    .bar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--lawms-line); background: #f8fafd; }
    .lbl { flex: 1; font-size: 13.5px; font-weight: 500; } .lbl small { color: var(--lawms-muted); font-weight: 400; margin-inline-start: 4px; }
    .modes { display: inline-flex; border-radius: 10px; background: var(--lawms-tint); padding: 2px; }
    .modes button { border: 0; background: transparent; font: inherit; font-size: 13px; padding: 4px 12px; border-radius: 8px; cursor: pointer; color: var(--lawms-muted); }
    .modes button.on { background: #fff; color: var(--lawms-navy); font-weight: 600; box-shadow: var(--lawms-shadow); }
    .tools { display: flex; flex-wrap: wrap; gap: 2px; padding: 4px 6px; border-bottom: 1px solid var(--lawms-line); }
    .tool { min-width: 34px; height: 32px; border: 0; border-radius: 8px; background: transparent; cursor: pointer; font: inherit; font-size: 14px; color: var(--lawms-ink); direction: ltr; }
    .tool:hover { background: var(--lawms-tint); } .tool.b { font-weight: 700; } .tool.i { font-style: italic; }
    textarea { display: block; width: 100%; box-sizing: border-box; border: 0; outline: 0; resize: vertical; padding: 10px 12px; font: inherit; font-size: 14.5px; line-height: 1.7; min-height: 120px; }
    .foot { display: flex; justify-content: space-between; padding: 4px 12px 8px; font-size: 12px; color: var(--lawms-muted); }
    .pv { padding: 12px 14px; min-height: 120px; }
    .empty { margin: 0; padding: 0 14px 14px; color: var(--lawms-muted); }
  `,
})
export class MarkdownEditorComponent {
  readonly value = model('');
  readonly label = input('tasks.fields.description');
  readonly placeholder = input('tasks.md.placeholder');
  readonly required = input(false);
  readonly rows = input(6);
  readonly max = input(8000);
  protected readonly TOOLS = TOOLS;
  protected readonly id = `md-${Math.random().toString(36).slice(2, 9)}`;
  protected readonly preview = signal(false);
  protected readonly focused = signal(false);
  protected readonly html = signal<SafeHtml>('');
  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly language = inject(LanguageService);

  protected async showPreview(): Promise<void> {
    this.html.set(this.sanitizer.bypassSecurityTrustHtml(await renderMarkdown(this.value())));
    this.preview.set(true);
  }

  protected run(cmd: MdCommand): void {
    const el = this.area()?.nativeElement;
    const start = el?.selectionStart ?? this.value().length;
    const end = el?.selectionEnd ?? start;
    const r = applyMarkdown(cmd, this.value(), start, end, this.language.t('tasks.md.sample'));
    this.value.set(r.text);
    queueMicrotask(() => { if (el) { el.value = r.text; el.focus(); el.setSelectionRange(r.start, r.end); } });
  }

  protected keys(e: KeyboardEvent): void {
    if (!(e.ctrlKey || e.metaKey)) return;
    const cmd: MdCommand | null = e.key === 'b' ? 'bold' : e.key === 'i' ? 'italic' : e.key === 'k' ? 'link' : null;
    if (cmd) { e.preventDefault(); this.run(cmd); }
  }
}

/** Read-only Markdown (task description). */
@Component({
  selector: 'lawms-md-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="lawms-md" data-testid="md-view" [innerHTML]="html()"></div>`,
})
export class MarkdownViewComponent {
  readonly source = input('');
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly html = signal<SafeHtml>('');
  private readonly text = computed(() => this.source());

  constructor() {
    effect(() => {
      const s = this.text();
      // Rendering is async: only the latest source may set the HTML.
      untracked(() => void renderMarkdown(s).then((h) => { if (this.text() === s) this.html.set(this.sanitizer.bypassSecurityTrustHtml(h)); }));
    });
  }
}
