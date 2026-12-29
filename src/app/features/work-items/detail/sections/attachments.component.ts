import { HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../../core/auth/auth.store';
import { P } from '../../../../core/auth/permissions';
import { ApiError } from '../../../../core/http/api-error';
import { errorMessage } from '../../../../core/i18n/error-message';
import { LanguageService } from '../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../core/ui/icon.component';
import { formatRelative } from '../../../../core/util/format';
import { SidePanel } from '../../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../../layout/viewport';
import { AddDocumentComponent } from '../../../documents/create/add-document.component';
import { DocumentLinkKind } from '../../../documents/data/document.models';
import { addDocumentQuery } from '../../../documents/shared/document-rules';
import { WorkItemsApi } from '../../data/work-items.api';
import { SectionSource } from '../../shared/section-source';
import { AttachmentItem, AttachmentList } from '../../data/work-item.models';
import { PreviewDialogComponent } from '../../dialogs/preview.dialog';
import { ReasonDialogComponent, ReasonDialogData } from '../../dialogs/reason.dialog';
import { PersonComponent } from '../../shared/chips';
import { canPreview, formatBytes, kindTag, preCheck } from '../../shared/files';

interface Upload {
  key: number; file: File; progress: number; state: 'checking' | 'uploading' | 'done' | 'refused' | 'cancelled';
  message: string; sub: Subscription | null;
}

/**
 * Files on a work item (design row 9 A): drop zone and "choose from your device", per-file progress with
 * cancel and the server's reason when a file is refused, quota, the file table and a sandboxed preview.
 */
@Component({
  selector: 'lawms-wi-attachments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatMenuModule, MatSlideToggleModule, TranslatePipe, IconComponent, PersonComponent],
  template: `
    @if (list(); as l) {
      @if (l.canAttach && !compact()) {
        <div class="drop" [class.over]="over()" (dragover)="onDragOver($event)" (dragleave)="over.set(false)" (drop)="onDrop($event)" data-testid="drop-zone">
          <lawms-icon name="upload" [size]="22" />
          <strong>{{ 'workItems.files.drop' | t }} <label class="pick">{{ 'workItems.files.choose' | t }}
            <input type="file" multiple [attr.accept]="l.limits.allowedExtensions.join(',')" (change)="onPick($event)" data-testid="file-input" /></label></strong>
          <small>{{ 'workItems.files.limits' | t: { size: size(l.limits.maxFileBytes), count: l.limits.maxFilesPerUpload } }}</small>
        </div>
      }
      @if (uploads().length) {
        <ul class="queue" aria-live="polite">
          @for (u of uploads(); track u.key) {
            <li data-testid="upload-row" [attr.data-state]="u.state">
              <span class="tile" [class]="'k-' + tileKind(u.file.name)">{{ tag(u.file.name) }}</span>
              <div class="qb">
                <span class="nm">{{ u.file.name }}</span>
                @switch (u.state) {
                  @case ('uploading') { <span class="bar"><span [style.width.%]="u.progress"></span></span><small>{{ u.progress < 100 ? (u.progress + '%') : ('workItems.files.checking' | t) }}</small> }
                  @case ('done') { <small class="ok"><lawms-icon name="check" [size]="13" />{{ 'workItems.files.uploaded' | t }}</small> }
                  @case ('refused') { <small class="bad" data-testid="upload-refused"><lawms-icon name="alert" [size]="13" />{{ 'workItems.files.refused' | t }}: {{ u.message }}</small> }
                  @case ('cancelled') { <small class="muted">{{ 'workItems.files.cancelled' | t }}</small> }
                }
              </div>
              @if (u.state === 'uploading') { <button mat-stroked-button type="button" (click)="cancel(u)">{{ 'common.cancel' | t }}</button> }
              @else { <button mat-stroked-button type="button" (click)="dismiss(u)">{{ 'workItems.files.dismiss' | t }}</button> }
            </li>
          }
        </ul>
      }
      @if (!compact()) {
        <div class="head">
          <h3>{{ 'workItems.files.title' | t }}</h3>
          <span class="quota"><span class="qbar"><span [style.width.%]="quotaPct()"></span></span>{{ 'workItems.files.quota' | t: { used: size(l.limits.usedBytes), total: size(l.limits.quotaBytes), count: l.limits.activeFiles } }}</span>
          @if (canSeeRemoved()) { <mat-slide-toggle [checked]="showRemoved()" (change)="toggleRemoved($event.checked)">{{ 'workItems.files.showRemoved' | t }}</mat-slide-toggle> }
        </div>
      }
      @if (compact()) {
        <ul class="mini">
          @for (f of active().slice(0, 3); track f.id) {
            <li><span class="tile" [class]="'k-' + f.kind">{{ tag(f.name, f.kind) }}</span><button type="button" class="link" (click)="preview(f)" [disabled]="!previewable(f)">{{ f.name }}</button><small>{{ size(f.sizeBytes) }}</small>
              @if (canSaveAs(f)) { <button mat-icon-button type="button" (click)="saveAsDocument(f)" [attr.aria-label]="('documents.saveAs' | t) + ' ' + f.name" [title]="'documents.saveAs' | t" data-testid="file-save-as-document"><lawms-icon name="folder" [size]="17" /></button> }</li>
          } @empty { <li class="muted">{{ 'workItems.files.empty' | t }}</li> }
        </ul>
      } @else {
        <div class="scroll">
          <table>
            <thead><tr><th scope="col" class="tc"><span class="visually-hidden">{{ 'workItems.files.type' | t }}</span></th><th scope="col">{{ 'workItems.files.name' | t }}</th><th scope="col">{{ 'workItems.files.size' | t }}</th>
              <th scope="col">{{ 'workItems.files.by' | t }}</th><th scope="col">{{ 'workItems.files.date' | t }}</th><th scope="col"><span class="visually-hidden">{{ 'common.actions' | t }}</span></th></tr></thead>
            <tbody>
              @for (f of shown(); track f.id) {
                <tr data-testid="file-row" [class.removed]="!!f.removedAt">
                  <td class="tc"><span class="tile" [class]="'k-' + f.kind">{{ tag(f.name, f.kind) }}</span></td>
                  <td class="fn"><span class="nm">{{ f.name }}</span>
                    @if (f.description) { <small class="muted">{{ f.description }}</small> }
                    @if (f.removedAt) { <small class="bad">{{ 'workItems.files.removedNote' | t }}@if (f.removalReason) {: {{ f.removalReason }}}</small> }
                    @if (f.scanStatus === 'pending') { <small class="muted">{{ 'workItems.files.scanPending' | t }}</small> }</td>
                  <td class="muted nowrap">{{ size(f.sizeBytes) }}</td>
                  <td><lawms-wi-person [user]="f.uploadedBy" [size]="26" /></td>
                  <td class="muted nowrap">{{ when(f.uploadedAt) }}</td>
                  <td class="acts">
                    @if (previewable(f)) { <button mat-icon-button type="button" (click)="preview(f)" [attr.aria-label]="('workItems.files.preview' | t) + ' ' + f.name" data-testid="file-preview"><lawms-icon name="eye" [size]="17" /></button> }
                    @if (f.canDownload) { <button mat-icon-button type="button" (click)="download(f)" [attr.aria-label]="('workItems.files.download' | t) + ' ' + f.name" data-testid="file-download"><lawms-icon name="download" [size]="17" /></button> }
                    @if (f.canRename || f.canRemove || f.canRestore || canSaveAs(f)) {
                      <button mat-icon-button type="button" [matMenuTriggerFor]="m" [attr.aria-label]="('common.more' | t) + ' ' + f.name" data-testid="file-more"><lawms-icon name="more" [size]="17" /></button>
                      <mat-menu #m="matMenu">
                        @if (canSaveAs(f)) { <button mat-menu-item type="button" (click)="saveAsDocument(f)" data-testid="file-save-as-document">{{ 'documents.saveAs' | t }}</button> }
                        @if (f.canRename) { <button mat-menu-item type="button" (click)="rename(f)">{{ 'workItems.files.rename' | t }}</button> }
                        @if (f.canRemove) { <button mat-menu-item type="button" (click)="remove(f)">{{ 'workItems.files.remove' | t }}</button> }
                        @if (f.canRestore) { <button mat-menu-item type="button" (click)="restore(f)">{{ 'workItems.files.restore' | t }}</button> }
                      </mat-menu>
                    }
                  </td>
                </tr>
              } @empty { <tr><td colspan="6" class="empty">{{ 'workItems.files.empty' | t }}</td></tr> }
            </tbody>
          </table>
        </div>
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    } @else if (error()) {
      <div class="lawms-alert error" role="alert">{{ error() }}</div>
    }
  `,
  styleUrl: './attachments.component.scss',
})
export class AttachmentsComponent {
  readonly itemId = input.required<string>();
  /** Panel: the first files only, no upload. */
  readonly compact = input(false);
  readonly changed = output<number>();

  /** Work item by default; tasks pass their own client (feature 06). */
  readonly source = input<SectionSource | null>(null);
  /** Feature 11: the record these files are on, when documents may be added to it (`add_document`); offers "Save as document" on each file. */
  readonly documentRecord = input<{ kind: DocumentLinkKind; reference: string } | null>(null);
  private readonly workItems = inject(WorkItemsApi);
  private get api(): SectionSource { return this.source() ?? this.workItems; }
  private readonly dialog = inject(MatDialog);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly viewport = inject(Viewport);
  private readonly canAddDocuments = inject(AuthStore).hasAll([P.documents.read, P.documents.create]);
  private readonly language = inject(LanguageService);
  protected readonly list = signal<AttachmentList | null>(null);
  protected readonly uploads = signal<Upload[]>([]);
  protected readonly showRemoved = signal(false);
  protected readonly over = signal(false);
  protected readonly error = signal('');
  protected readonly active = computed(() => (this.list()?.items ?? []).filter((f) => !f.removedAt));
  protected readonly shown = computed(() => (this.showRemoved() ? this.list()?.items ?? [] : this.active()));
  protected readonly canSeeRemoved = computed(() => !!this.list()?.canAttach);
  protected readonly quotaPct = computed(() => {
    const l = this.list()?.limits;
    return l && l.quotaBytes > 0 ? Math.min(100, Math.round((l.usedBytes / l.quotaBytes) * 100)) : 0;
  });
  private seq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.uploads().forEach((u) => u.sub?.unsubscribe()));
    effect(() => { this.itemId(); untracked(() => void this.load()); });
  }

  protected size(bytes: number): string { return formatBytes(bytes, this.language.lang()); }
  protected tag(name: string, kind = ''): string { return kindTag(kind, name); }
  protected previewable(f: AttachmentItem): boolean { return canPreview(f); }
  protected tileKind(name: string): string { return (name.split('.').pop() ?? '').toLowerCase(); }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected onDragOver(e: DragEvent): void { e.preventDefault(); this.over.set(true); }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.over.set(false);
    this.start(Array.from(e.dataTransfer?.files ?? []));
  }

  protected onPick(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.start(Array.from(input.files ?? []));
    input.value = '';
  }

  /** Checks each file locally (fast answer), then sends the good ones one by one in parallel. */
  start(files: File[]): void {
    const l = this.list();
    if (!l || !files.length) return;
    const limits = l.limits;
    let room = Math.max(0, limits.maxActiveFiles - limits.activeFiles);
    let space = Math.max(0, limits.quotaBytes - limits.usedBytes);
    files.slice(0, limits.maxFilesPerUpload + 20).forEach((file, i) => {
      const u: Upload = { key: ++this.seq, file, progress: 0, state: 'checking', message: '', sub: null };
      const check = preCheck(file, limits.allowedExtensions, limits.maxFileBytes);
      if (i >= limits.maxFilesPerUpload) return this.refuse(u, this.language.t('workItems.files.check.count', { count: limits.maxFilesPerUpload }));
      if (!check.ok) return this.refuse(u, this.language.t(`workItems.files.check.${check.code}`, { size: this.size(limits.maxFileBytes) }));
      if (room <= 0) return this.refuse(u, this.language.t('errors.Attachment.ItemFileLimit'));
      if (file.size > space) return this.refuse(u, this.language.t('errors.Attachment.ItemQuotaExceeded'));
      room--;
      space -= file.size;
      this.send(u);
    });
  }

  protected cancel(u: Upload): void {
    u.sub?.unsubscribe();
    this.patch(u.key, { state: 'cancelled', sub: null });
  }

  protected dismiss(u: Upload): void { this.uploads.update((l) => l.filter((x) => x.key !== u.key)); }

  /** A copy under a reference number of its own (11 03-design §5). A file that waits for the virus scan can't be saved this way. */
  protected canSaveAs(f: AttachmentItem): boolean {
    return !!this.documentRecord() && this.canAddDocuments && !f.removedAt && f.canDownload && f.scanStatus !== 'pending';
  }

  protected saveAsDocument(f: AttachmentItem): void {
    const record = this.documentRecord();
    if (!record) return;
    const from = addDocumentQuery(record.kind, record.reference, f.id);
    if (this.viewport.phone()) { void this.router.navigate(['/documents/new'], { queryParams: from }); return; }
    this.panel.open({ component: AddDocumentComponent, inputs: { inPanel: true, ...from }, title: 'documents.create.fromFileTitle', fullPageUrl: ['/documents/new'], fullPageQuery: from });
  }

  protected preview(f: AttachmentItem): void {
    this.dialog.open(PreviewDialogComponent, { data: { itemId: this.itemId(), file: f, download: () => this.download(f), source: this.api }, width: '960px', maxWidth: '96vw' });
  }

  protected async download(f: AttachmentItem): Promise<void> {
    try {
      const blob = await firstValueFrom(this.api.content(this.itemId(), f.id, false));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      a.rel = 'noopener';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected rename(f: AttachmentItem): void {
    const base = f.name.replace(/\.[^.]+$/, '');
    const data: ReasonDialogData = {
      title: 'workItems.files.rename', confirm: 'common.save', label: 'workItems.files.newName', required: true, max: 200,
      body: f.name,
      run: async (text) => {
        const updated = await firstValueFrom(this.api.renameAttachment(this.itemId(), f.id, text ?? base, null));
        this.replace(updated);
      },
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' });
  }

  protected remove(f: AttachmentItem): void {
    const data: ReasonDialogData = {
      title: 'workItems.files.removeTitle', confirm: 'workItems.files.remove', body: 'workItems.files.removeBody', required: true, danger: true,
      run: async (text) => { await firstValueFrom(this.api.removeAttachment(this.itemId(), f.id, text ?? '')); await this.load(); this.changed.emit(this.active().length); },
    };
    this.dialog.open(ReasonDialogComponent, { data, width: '520px' });
  }

  protected async restore(f: AttachmentItem): Promise<void> {
    try {
      this.replace(await firstValueFrom(this.api.restoreAttachment(this.itemId(), f.id)));
      await this.load();
      this.changed.emit(this.active().length);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected toggleRemoved(on: boolean): void {
    this.showRemoved.set(on);
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.list.set(await firstValueFrom(this.api.attachments(this.itemId(), this.showRemoved())));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  private send(u: Upload): void {
    u.state = 'uploading';
    this.uploads.update((l) => [...l, u]);
    u.sub = this.api.upload(this.itemId(), u.file, null).subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress) this.patch(u.key, { progress: ev.total ? Math.round((ev.loaded / ev.total) * 100) : 0 });
        if (ev.type === HttpEventType.Response) {
          const r = ev.body;
          const refused = r?.rejected[0];
          if (refused) this.patch(u.key, { state: 'refused', message: this.reason(refused.code, refused.message), sub: null });
          else this.patch(u.key, { state: 'done', progress: 100, sub: null });
          void this.load().then(() => this.changed.emit(this.active().length));
        }
      },
      error: (e: unknown) => {
        const msg = e instanceof ApiError ? errorMessage(this.language, e) : this.language.t('errors.General.Unknown');
        this.patch(u.key, { state: 'refused', message: msg, sub: null });
      },
    });
  }

  private reason(code: string, fallback: string): string {
    const key = `errors.${code}`;
    return this.language.has(key) ? this.language.t(key) : fallback;
  }

  private refuse(u: Upload, message: string): void {
    this.uploads.update((l) => [...l, { ...u, state: 'refused', message }]);
  }

  private patch(key: number, p: Partial<Upload>): void {
    this.uploads.update((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }

  private replace(f: AttachmentItem): void {
    this.list.update((l) => (l ? { ...l, items: l.items.map((x) => (x.id === f.id ? f : x)) } : l));
  }
}
