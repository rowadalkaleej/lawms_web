import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { FileViewerComponent, ViewerFile } from '../../../shared/file-viewer/file-viewer.component';
import { DocumentVersion } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { downloadName } from './document-rules';

/** Shows one version of a document when it is a PDF or a picture. The file is asked for once per version: every opening is recorded. */
@Component({
  selector: 'lawms-document-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, FileViewerComponent],
  template: `
    @if (error()) { <div class="lawms-alert error" role="alert" data-testid="document-preview-error">{{ error() }}</div> }
    @else if (file(); as f) { <lawms-file-viewer [file]="f" testId="document-preview" /> }
    @else { <p class="muted">{{ 'common.loading' | t }}</p> }
  `,
  styles: `:host { display: block; } .muted { color: var(--lawms-muted); margin: 0; }`,
})
export class DocumentPreviewComponent {
  readonly documentId = input.required<string>();
  readonly version = input.required<DocumentVersion>();
  private readonly api = inject(DocumentsApi);
  private readonly language = inject(LanguageService);
  protected readonly file = signal<ViewerFile | null>(null);
  protected readonly error = signal('');
  private readonly key = computed(() => `${this.documentId()}/${this.version().number}`);
  private run = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.run++);
    effect(() => { this.key(); untracked(() => void this.load()); });
  }

  private async load(): Promise<void> {
    const run = ++this.run;
    const v = this.version();
    this.file.set(null);
    this.error.set('');
    try {
      const blob = await firstValueFrom(this.api.content(this.documentId(), v.number, true));
      if (run === this.run) this.file.set({ name: v.name ?? '', kind: v.kind ?? '', blob });
    } catch (e) {
      if (run === this.run) this.error.set(errorMessage(this.language, e));
    }
  }
}

export interface DocumentPreviewData { documentId: string; reference: string; version: DocumentVersion; }

/** Any version, not only the current one, in a dialog. */
@Component({
  selector: 'lawms-document-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, TranslatePipe, IconComponent, DocumentPreviewComponent],
  template: `
    <div class="head">
      <h2 mat-dialog-title class="ttl">{{ 'documents.versionN' | t: { n: data.version.number } }} · <span class="ltr">{{ data.version.name }}</span></h2>
      @if (data.version.canDownload) { <button mat-stroked-button type="button" (click)="save()"><lawms-icon name="download" [size]="16" class="gap" />{{ 'workItems.files.download' | t }}</button> }
      <button mat-icon-button type="button" mat-dialog-close [attr.aria-label]="'common.close' | t"><lawms-icon name="x" [size]="18" /></button>
    </div>
    <mat-dialog-content class="content">
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <lawms-document-preview [documentId]="data.documentId" [version]="data.version" />
    </mat-dialog-content>
  `,
  styles: `
    .head { display: flex; align-items: center; gap: 8px; padding-inline-end: 12px; }
    .ttl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .gap { margin-inline-end: 6px; } .content { max-height: 78vh; }
  `,
})
export class DocumentPreviewDialogComponent {
  protected readonly data = inject<DocumentPreviewData>(MAT_DIALOG_DATA);
  private readonly api = inject(DocumentsApi);
  private readonly language = inject(LanguageService);
  protected readonly error = signal('');

  protected async save(): Promise<void> {
    this.error.set('');
    try {
      await downloadVersion(this.api, this.data);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}

/** Saves a version under its document's reference and version number (03-design §5). */
export async function downloadVersion(api: DocumentsApi, d: DocumentPreviewData): Promise<void> {
  const blob = await firstValueFrom(api.content(d.documentId, d.version.number, false));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName(d.reference, d.version);
  a.rel = 'noopener';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
