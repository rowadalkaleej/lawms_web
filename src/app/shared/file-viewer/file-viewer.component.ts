import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

/** A file to show: `kind` is what the server found in its content, not what its name says. */
export interface ViewerFile { name: string; kind: string; blob: Blob; }

/** The blob typed from the server-checked kind, never from the response, so the frame cannot render HTML. */
export function typedBlob(file: Pick<ViewerFile, 'kind' | 'blob'>): Blob {
  const type = file.kind === 'pdf' ? 'application/pdf' : file.blob.type.startsWith('image/') ? file.blob.type : 'application/octet-stream';
  return new Blob([file.blob], { type });
}

/**
 * Shows a PDF in a frame or a picture as an image, from a blob (the token travels in the request header, not in a URL). The object URL
 * is revoked when another file is shown and when the viewer goes away. Nothing is shown without a file.
 */
@Component({
  selector: 'lawms-file-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (url(); as u) {
      <figure [attr.data-testid]="testId()">
        @if (file()?.kind === 'pdf') { <iframe [src]="u" [title]="file()?.name"></iframe> } @else { <img [src]="u" [alt]="file()?.name" /> }
      </figure>
    }
  `,
  styles: `
    figure { margin: 0; }
    iframe { width: 100%; height: 62vh; min-height: 360px; border: 0; border-radius: 12px; background: #f2f4f8; }
    img { max-width: 100%; max-height: 62vh; display: block; margin: 0 auto; border-radius: 12px; }
  `,
})
export class FileViewerComponent {
  readonly file = input<ViewerFile | null>(null);
  readonly testId = input('file-viewer');
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly url = signal<SafeResourceUrl | null>(null);
  private objectUrl: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
    effect(() => {
      const file = this.file();
      this.release();
      if (!file) { this.url.set(null); return; }
      this.objectUrl = URL.createObjectURL(typedBlob(file));
      this.url.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
    });
  }

  private release(): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }
}
