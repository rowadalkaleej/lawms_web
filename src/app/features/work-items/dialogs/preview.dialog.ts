import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemsApi } from '../data/work-items.api';
import { AttachmentItem } from '../data/work-item.models';
import { SectionSource } from '../shared/section-source';

/** `source` is the client of the record the file is on (task, report, letter); a work item when left out. */
export interface PreviewData { itemId: string; file: AttachmentItem; download: () => void; source?: SectionSource; }

/**
 * File preview (09 §11): PDF in a frame (blob forced to application/pdf, so only the PDF viewer can load; Chrome
 * refuses its PDF viewer inside a sandboxed frame), images as an image, Markdown rendered without raw HTML and
 * sanitised with DOMPurify, text and CSV as plain text. The file comes as a blob (token in the header).
 */
@Component({
  selector: 'lawms-wi-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, TranslatePipe, IconComponent],
  template: `
    <div class="head">
      <h2 mat-dialog-title class="ttl">{{ data.file.name }}</h2>
      <button mat-stroked-button type="button" (click)="data.download()"><lawms-icon name="download" [size]="16" class="gap" />{{ 'workItems.files.download' | t }}</button>
      <button mat-icon-button type="button" mat-dialog-close [attr.aria-label]="'common.close' | t"><lawms-icon name="x" [size]="18" /></button>
    </div>
    <mat-dialog-content class="content" data-testid="preview">
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      @else if (loading()) { <p class="muted">{{ 'common.loading' | t }}</p> }
      @else {
        @switch (mode()) {
          @case ('pdf') { <iframe [src]="url()" title="{{ data.file.name }}" data-testid="preview-pdf"></iframe> }
          @case ('image') { <img [src]="url()" [alt]="data.file.name" /> }
          @case ('markdown') { <article class="md" [innerHTML]="html()" data-testid="preview-md"></article> }
          @default { <pre data-testid="preview-text">{{ text() }}</pre> }
        }
      }
    </mat-dialog-content>
  `,
  styles: `
    .head { display: flex; align-items: center; gap: 8px; padding-inline-end: 12px; }
    .ttl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gap { margin-inline-end: 6px; }
    .content { max-height: 78vh; }
    iframe { width: 100%; height: 72vh; border: 0; border-radius: 12px; background: #f2f4f8; }
    img { max-width: 100%; max-height: 72vh; display: block; margin: 0 auto; border-radius: 12px; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13.5px; background: #f6f8fb; padding: 14px; border-radius: 12px; direction: ltr; text-align: start; }
    .md { line-height: 1.8; overflow-wrap: anywhere; }
    .md :is(h1, h2, h3) { color: var(--lawms-navy); }
    .md pre, .md code { background: #f6f8fb; border-radius: 6px; padding: 2px 6px; direction: ltr; }
    .md table { border-collapse: collapse; } .md td, .md th { border: 1px solid var(--lawms-line); padding: 4px 8px; }
    .muted { color: var(--lawms-muted); }
  `,
})
export class PreviewDialogComponent {
  protected readonly data = inject<PreviewData>(MAT_DIALOG_DATA);
  private readonly workItems = inject(WorkItemsApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly language = inject(LanguageService);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly mode = signal<'pdf' | 'image' | 'markdown' | 'text'>('text');
  protected readonly url = signal<SafeResourceUrl | null>(null);
  protected readonly html = signal<SafeHtml | null>(null);
  protected readonly text = signal('');
  private objectUrl: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.objectUrl && URL.revokeObjectURL(this.objectUrl));
    void this.load();
  }

  private async load(): Promise<void> {
    const kind = this.data.file.kind;
    try {
      const blob = await firstValueFrom((this.data.source ?? this.workItems).content(this.data.itemId, this.data.file.id, kind === 'pdf' || kind === 'image'));
      if (kind === 'pdf' || kind === 'image') {
        this.mode.set(kind);
        // Re-type the blob from the server-checked kind, never from the response, so the frame cannot render HTML.
        const typed = new Blob([blob], { type: kind === 'pdf' ? 'application/pdf' : blob.type.startsWith('image/') ? blob.type : 'application/octet-stream' });
        this.objectUrl = URL.createObjectURL(typed);
        this.url.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
      } else if (kind === 'markdown') {
        this.mode.set('markdown');
        this.html.set(this.sanitizer.bypassSecurityTrustHtml(await renderMarkdown(await blob.text())));
      } else {
        this.mode.set('text');
        this.text.set(await blob.text());
      }
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}

/** Markdown → safe HTML: raw HTML in the source is escaped, then DOMPurify removes anything active. Loaded on demand. */
export async function renderMarkdown(source: string): Promise<string> {
  const [{ Marked }, { default: DOMPurify }] = await Promise.all([import('marked'), import('dompurify')]);
  const marked = new Marked({ gfm: true, async: false });
  marked.use({
    renderer: {
      html: ({ text }) => escapeHtml(text),
      // Links leave the app in a new tab without access to it (no window.opener, no referrer). DOMPurify still checks the URL.
      link(this: { parser: { parseInline(tokens: unknown[]): string } }, { href, title, tokens }) {
        const label = this.parser.parseInline(tokens);
        const t = title ? ` title="${escapeHtml(title)}"` : '';
        return `<a href="${escapeHtml(href)}"${t} target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
      },
    },
  });
  const raw = marked.parse(source) as string;
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true }, ADD_ATTR: ['target'], FORBID_TAGS: ['style', 'img', 'iframe', 'form', 'input'], FORBID_ATTR: ['style'],
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
