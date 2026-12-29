import { HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Observable, filter, firstValueFrom, tap } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatBytes, preCheck } from '../../work-items/shared/files';
import { DocumentUploadLimits } from '../data/document.models';

/** The one file of a document or version: drop or choose, a quick check against the server's limits, and the upload's progress (announced). */
@Component({
  selector: 'lawms-document-file',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    @if (file(); as f) {
      <div class="one" data-testid="document-file"><lawms-icon name="file" [size]="18" /><span class="grow"><bdi class="ltr nm">{{ f.name }}</bdi><small>{{ size(f.size) }}</small></span>
        @if (progress() === null) { <button mat-button type="button" (click)="file.set(null)" data-testid="document-file-change">{{ 'documents.file.change' | t }}</button> }</div>
    } @else {
      <div class="drop" [class.over]="over()" (dragover)="onDragOver($event)" (dragleave)="over.set(false)" (drop)="onDrop($event)" data-testid="document-drop">
        <lawms-icon name="upload" [size]="22" />
        <strong>{{ 'documents.file.drop' | t }} <label class="pick">{{ 'documents.file.choose' | t }}<input type="file" [attr.accept]="limits()?.allowedExtensions?.join(',') || null" (change)="onPick($event)" data-testid="document-file-input" /></label></strong>
        @if (limits(); as l) { <small>{{ 'documents.file.limits' | t: { size: size(l.maxFileBytes) } }}</small> }
      </div>
    }
    <div aria-live="polite">
      @if (progress() !== null) {
        <span class="bar" aria-hidden="true"><span [style.width.%]="progress()"></span></span>
        <small data-testid="document-progress">{{ progress()! < 100 ? language.t('documents.file.uploading', { n: progress()! }) : ('workItems.files.checking' | t) }}</small>
      }
    </div>
    @if (refused()) { <p class="bad" role="alert" data-testid="document-file-refused">{{ refused() }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; }
    .drop { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 20px 16px; border: 2px dashed #a9bfe3; border-radius: 18px; background: #f6f9fe; color: var(--lawms-navy); text-align: center; }
    .drop.over { border-color: var(--lawms-navy); background: var(--lawms-tint); } small { color: var(--lawms-muted); font-size: 12.5px; }
    .pick { text-decoration: underline; cursor: pointer; } .pick input { position: absolute; width: 1px; height: 1px; opacity: 0; } .pick:focus-within { outline: 3px solid var(--lawms-sky); border-radius: 4px; }
    .one { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--lawms-line); border-radius: 14px; background: #f6f9fe; color: var(--lawms-navy); }
    .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; } .nm { overflow-wrap: anywhere; font-weight: 500; }
    .bar { display: block; height: 6px; border-radius: 999px; background: #e6eefa; overflow: hidden; margin-bottom: 4px; } .bar span { display: block; height: 100%; background: var(--lawms-navy); transition: width 0.2s; }
    .bad { margin: 0; color: var(--lawms-red-text); font-size: 13px; }
  `,
})
export class DocumentFileFieldComponent {
  readonly file = model<File | null>(null);
  readonly limits = input<DocumentUploadLimits | null>(null);
  /** 0–100 while sending, else null. */
  readonly progress = input<number | null>(null);
  protected readonly language = inject(LanguageService);
  protected readonly over = signal(false);
  protected readonly refused = signal('');

  protected size(bytes: number): string { return formatBytes(bytes, this.language.lang()); }
  protected onDragOver(e: DragEvent): void { e.preventDefault(); this.over.set(true); }
  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.over.set(false);
    this.take(Array.from(e.dataTransfer?.files ?? []));
  }
  protected onPick(e: Event): void {
    const el = e.target as HTMLInputElement;
    this.take(Array.from(el.files ?? []));
    el.value = '';
  }

  private take(files: File[]): void {
    const [file] = files;
    if (!file) return;
    const l = this.limits();
    const check = l ? preCheck(file, l.allowedExtensions, l.maxFileBytes) : { ok: true };
    this.refused.set(files.length > 1 ? this.language.t('documents.file.oneOnly')
      : check.ok || !l ? '' : this.language.t(`workItems.files.check.${check.code}`, { size: this.size(l.maxFileBytes) }));
    if (check.ok && files.length === 1) this.file.set(file);
  }
}

/** Runs an upload and reports its progress; null when the form went away and the upload was stopped. */
export async function runUpload<T>(call: Observable<HttpEvent<T>>, destroy: DestroyRef, progress: (percent: number) => void): Promise<T | null> {
  progress(0);
  const done = await firstValueFrom(call.pipe(
    tap((e) => { if (e.type === HttpEventType.UploadProgress) progress(e.total ? Math.round((e.loaded / e.total) * 100) : 0); }),
    filter((e): e is HttpResponse<T> => e.type === HttpEventType.Response),
    takeUntilDestroyed(destroy),
  ), { defaultValue: null });
  return done?.body ?? null;
}
