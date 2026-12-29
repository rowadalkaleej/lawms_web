import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { Observable, firstValueFrom, map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { isolateLtr } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { CorrespondenceApi } from '../../correspondence/data/correspondence.api';
import { ReportsApi } from '../../reports/data/reports.api';
import { TasksApi } from '../../tasks/data/tasks.api';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { SectionSource } from '../../work-items/shared/section-source';
import {
  Confidentiality, CreateDocumentRequest, CreateDocumentResponse, DOCUMENT_LIMITS, DocumentAudience, DocumentLinkKind, DocumentRecordPick, PersonOption,
} from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import { DocumentAudienceComponent, audienceAnswer } from '../shared/document-audience.component';
import { addProblems, titleFromFileName } from '../shared/document-rules';
import { DocumentFileFieldComponent, runUpload } from '../shared/file-field.component';
import { DocumentRecordPickerComponent } from '../shared/record-picker.component';

/** The file already on a record that is saved as a document (S6). */
interface FromAttachment { id: string; name: string; }

/**
 * Add a document (06-frontend §2): the file first, the title filled from its name, then category, link, description, version note and level.
 * Nothing is preselected without a link; on a restricted record the level is fixed. A restricted document asks who it is for, and a line
 * says who will be able to open it. A refused file keeps everything typed. Opened from a record, or with a file dropped on the list, or
 * with a file of a record ("Save as document").
 */
@Component({
  selector: 'lawms-add-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, RouterLink, TranslatePipe, IconComponent, DocumentAudienceComponent,
    DocumentFileFieldComponent, DocumentRecordPickerComponent,
  ],
  host: { '[class.in-panel]': 'inPanel()' },
  templateUrl: './add-document.component.html',
  styleUrl: './add-document.component.scss',
})
export class AddDocumentComponent {
  readonly inPanel = input(false);
  /** From the URL (?workItem=&task=&report=&letter=) or the side panel: the reference of the record the document goes on. */
  readonly workItem = input<string | undefined>();
  readonly task = input<string | undefined>();
  readonly report = input<string | undefined>();
  readonly letter = input<string | undefined>();
  /** With a record: the id of one of its files, to save a copy as a document. */
  readonly attachment = input<string | undefined>();
  /** Side panel only: the file that was dropped on the list. */
  readonly dropped = input<unknown>(null);

  private readonly api = inject(DocumentsApi);
  private readonly workItems = inject(WorkItemsApi);
  private readonly tasks = inject(TasksApi);
  private readonly reports = inject(ReportsApi);
  private readonly letters = inject(CorrespondenceApi);
  protected readonly store = inject(DocumentsStore);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  private readonly destroy = inject(DestroyRef);
  protected readonly language = inject(LanguageService);
  private readonly me = inject(AuthStore).user()?.id ?? '';
  protected readonly LIMITS = DOCUMENT_LIMITS;
  protected readonly LEVELS: readonly Confidentiality[] = ['internal', 'restricted'];

  protected readonly file = signal<File | null>(null);
  protected readonly source = signal<FromAttachment | null>(null);
  private readonly typedTitle = signal<string | null>(null);
  protected readonly categoryId = signal('');
  protected readonly record = signal<DocumentRecordPick | null>(null);
  protected readonly unpicked = signal(false);
  protected readonly description = signal('');
  protected readonly note = signal('');
  private readonly chosenLevel = signal<Confidentiality | null>(null);
  protected readonly audience = signal<DocumentAudience | null>(null);
  protected readonly people = signal<PersonOption[]>([]);
  protected readonly onlyMe = signal(false);
  /** The record the form was opened from: nothing is saved before it is known (it decides the level). */
  protected readonly context = signal<'ready' | 'loading' | 'failed'>('ready');
  protected readonly fromRecord = computed(() => !!(this.workItem() ?? this.task() ?? this.report() ?? this.letter()));
  protected readonly progress = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  /** Follows the file until the person types a title of their own. */
  protected readonly title = computed(() => this.typedTitle() ?? titleFromFileName(this.file()?.name ?? this.source()?.name ?? ''));
  protected readonly recordRestricted = computed(() => this.record()?.level === 'restricted');
  /** Fixed on a restricted record, internal by default on an internal one, and not chosen at all without a link (Q2, RV3). */
  protected readonly level = computed<Confidentiality | null>(() => (this.recordRestricted() ? 'restricted' : this.chosenLevel() ?? (this.record() ? 'internal' : null)));
  protected readonly problems = computed(() => new Set(addProblems({
    hasFile: !!this.file() || !!this.source(), title: this.title(), categoryId: this.categoryId(), description: this.description(), note: this.note(),
    unpicked: this.unpicked(), level: this.level(), recordRestricted: this.recordRestricted(),
    audience: audienceAnswer(this.audience(), this.people(), this.onlyMe(), this.me),
  })));
  protected readonly uploadsOff = computed(() => this.store.meta()?.limits.uploadsEnabled === false);
  protected readonly canSave = computed(() => !this.problems().size && !this.busy() && this.context() === 'ready' && !this.uploadsOff());

  constructor() {
    this.store.ensureMeta().catch((e) => this.error.set(errorMessage(this.language, e)));
    effect(() => { const f = this.dropped(); if (f instanceof File) untracked(() => this.file.set(f)); });
    effect(() => {
      const from: [DocumentLinkKind, string | undefined][] = [
        ['correspondence', this.letter()], ['report', this.report()], ['task', this.task()], ['work_item', this.workItem()],
      ];
      const attachment = this.attachment();
      untracked(() => { const f = from.find(([, ref]) => ref); if (f) void this.loadContext(f[0], f[1]!, attachment); });
    });
  }

  protected setTitle(v: string): void { this.typedTitle.set(v); }
  protected setLevel(l: Confidentiality): void { this.chosenLevel.set(l); }
  protected cancel(): void { if (this.inPanel()) this.panel.close(); else void this.router.navigate(['/documents']); }

  protected async save(): Promise<void> {
    const level = this.level();
    if (!level || !this.canSave()) return;
    const restricted = level === 'restricted';
    const record = this.record();
    const data: CreateDocumentRequest = {
      title: this.title().trim(), categoryId: this.categoryId(), description: this.description().trim() || null, linkKind: record?.kind ?? null, linkId: record?.id ?? null,
      note: this.note().trim() || null, confidentiality: level, audience: restricted ? this.audience() : null,
      people: restricted ? this.people().map((p) => p.user.id) : [], onlyMe: restricted && this.onlyMe(),
    };
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await this.send(data, record);
      if (r) this.done(r);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.progress.set(null);
      this.busy.set(false);
    }
  }

  private async send(data: CreateDocumentRequest, record: DocumentRecordPick | null): Promise<CreateDocumentResponse | null> {
    const source = this.source();
    if (source && record) return firstValueFrom(this.api.createFromAttachment({ ...data, attachmentKind: record.kind, attachmentId: source.id }));
    const file = this.file();
    return file ? runUpload(this.api.create(data, file), this.destroy, (n) => this.progress.set(n)) : null;
  }

  private done(r: CreateDocumentResponse): void {
    this.store.notifyChanged(r.reference);
    this.snack.open(this.language.t('documents.create.done', { reference: isolateLtr(r.reference) }), undefined, { duration: 6000 });
    if (this.inPanel()) this.panel.close();
    void this.router.navigate(['/documents', r.reference], { replaceUrl: !this.inPanel() });
  }

  private async loadContext(kind: DocumentLinkKind, reference: string, attachment: string | undefined): Promise<void> {
    this.context.set('loading');
    try {
      const { record, files } = this.recordClient(kind, reference);
      const r = await firstValueFrom(record);
      if (attachment) {
        const f = (await firstValueFrom(files.attachments(r.id))).items.find((x) => x.id === attachment && !x.removedAt);
        if (!f) throw new Error('The file is gone.');
        this.source.set({ id: f.id, name: f.name });
      }
      this.record.set(r);
      this.context.set('ready');
    } catch (e) {
      this.context.set('failed');
      this.error.set(attachment && !(e as { code?: string }).code ? this.language.t('errors.Attachment.NotFound') : errorMessage(this.language, e));
    }
  }

  private recordClient(kind: DocumentLinkKind, reference: string): { record: Observable<DocumentRecordPick>; files: SectionSource } {
    switch (kind) {
      case 'work_item':
        return { files: this.workItems, record: this.workItems.get(reference).pipe(map((res) => { const w = res.body!; return { kind, id: w.id, reference: w.reference, title: w.title, level: w.confidentiality }; })) };
      case 'task':
        return { files: this.tasks, record: this.tasks.get(reference).pipe(map((t) => ({ kind, id: t.id, reference: t.reference, title: t.title, level: t.confidentiality as Confidentiality }))) };
      case 'report':
        return { files: this.reports, record: this.reports.get(reference).pipe(map((r) => ({ kind, id: r.id, reference: r.reference, title: r.title, level: r.effectiveLevel }))) };
      case 'correspondence':
        return { files: this.letters, record: this.letters.get(reference).pipe(map((l) => ({ kind, id: l.id, reference: l.reference, title: l.subject, level: l.confidentiality }))) };
    }
  }
}
