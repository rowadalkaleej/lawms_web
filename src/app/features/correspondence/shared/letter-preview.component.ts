import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FileViewerComponent, ViewerFile } from '../../../shared/file-viewer/file-viewer.component';
import { CorrespondenceApi } from '../data/correspondence.api';

/** The first PDF or image of the letter, shown on its page. Nothing is shown when there is none. */
@Component({
  selector: 'lawms-letter-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileViewerComponent],
  template: `@if (file(); as f) { <lawms-file-viewer [file]="f" testId="letter-preview" /> }`,
  styles: `lawms-file-viewer { display: block; margin: 0 0 14px; }`,
})
export class LetterPreviewComponent {
  readonly letterId = input.required<string>();
  readonly reloadKey = input(0);
  private readonly api = inject(CorrespondenceApi);
  protected readonly file = signal<(ViewerFile & { id: string }) | null>(null);
  private run = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.run++);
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
      this.file.set(first && blob ? { id: first.id, name: first.name, kind: first.kind, blob } : null);
    } catch {
      /* the file list shows the error */
    }
  }
}
