import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { AttachmentItem } from '../../work-items/data/work-item.models';
import { CorrespondenceApi } from '../data/correspondence.api';

/** The first PDF or image of the letter, shown on its page. Nothing is shown when there is none. */
@Component({
  selector: 'lawms-letter-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (url(); as u) {
      <figure data-testid="letter-preview">
        @if (file()?.kind === 'pdf') { <iframe [src]="u" [title]="file()?.name"></iframe> } @else { <img [src]="u" [alt]="file()?.name" /> }
      </figure>
    }
  `,
  styles: `
    figure { margin: 0 0 14px; }
    iframe { width: 100%; height: 62vh; min-height: 360px; border: 0; border-radius: 12px; background: #f2f4f8; }
    img { max-width: 100%; max-height: 62vh; display: block; margin: 0 auto; border-radius: 12px; }
  `,
})
export class LetterPreviewComponent {
  readonly letterId = input.required<string>();
  readonly reloadKey = input(0);
  private readonly api = inject(CorrespondenceApi);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly file = signal<AttachmentItem | null>(null);
  protected readonly url = signal<SafeResourceUrl | null>(null);
  private objectUrl: string | null = null;
  private run = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.run++; this.release(); });
    effect(() => { const id = this.letterId(); this.reloadKey(); untracked(() => void this.load(id)); });
  }

  private async load(id: string): Promise<void> {
    const run = ++this.run;
    try {
      const list = await firstValueFrom(this.api.attachments(id));
      const first = list.items.find((f) => !f.removedAt && f.canPreview && (f.kind === 'pdf' || f.kind === 'image')) ?? null;
      if (run !== this.run || (first && first.id === this.file()?.id)) return;
      const blob = first ? await firstValueFrom(this.api.content(id, first.id, true)) : null;
      if (run !== this.run) return;
      this.release();
      this.file.set(first);
      if (!first || !blob) return;
      // Re-type the blob from the server-checked kind, never from the response, so the frame cannot render HTML.
      const type = first.kind === 'pdf' ? 'application/pdf' : blob.type.startsWith('image/') ? blob.type : 'application/octet-stream';
      this.objectUrl = URL.createObjectURL(new Blob([blob], { type }));
      this.url.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
    } catch {
      /* the file list shows the error */
    }
  }

  private release(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.url.set(null);
  }
}
