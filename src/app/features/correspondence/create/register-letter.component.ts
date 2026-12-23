import { HttpEventType, HttpResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { TasksApi } from '../../tasks/data/tasks.api';
import { UploadResult } from '../../work-items/data/work-item.models';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { formatBytes } from '../../work-items/shared/files';
import { CorrespondenceApi } from '../data/correspondence.api';
import { LETTER_TYPES, LetterDetail, LetterDirection, LetterType, PersonOption } from '../data/correspondence.models';
import { CorrespondenceStore } from '../data/correspondence.store';
import { LetterItemPick, LetterItemPickerComponent } from '../shared/item-picker.component';
import { directionOf, partyLabel, registerProblems, replyKind } from '../shared/letter-rules';

const SUBJECT_MAX = 200;

/** A file chosen in the form: sent right after the letter is saved; a refused one can be tried again. */
interface ChosenFile { file: File; state: 'waiting' | 'uploading' | 'done' | 'failed'; message: string; }

/**
 * Register a letter (06-frontend §2). The type comes first and changes the labels; reply fields show only for a
 * received letter. A reply takes its type, party, subject and work item from the original. Files are chosen here and
 * uploaded right after saving: if one fails the letter stays registered and the form offers to try that file again.
 */
@Component({
  selector: 'lawms-register-letter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, RouterLink, TranslatePipe, IconComponent, PersonPickerComponent,
    LetterItemPickerComponent,
  ],
  host: { '[class.in-panel]': 'inPanel()' },
  templateUrl: './register-letter.component.html',
  styleUrl: './register-letter.component.scss',
})
export class RegisterLetterComponent {
  readonly inPanel = input(false);
  /** From the URL (?type=&replyTo=&workItem=&task=) or the side panel: a type and the references of the related records. */
  readonly type = input<string | undefined>();
  readonly replyTo = input<string | undefined>();
  readonly workItem = input<string | undefined>();
  readonly task = input<string | undefined>();

  private readonly api = inject(CorrespondenceApi);
  private readonly workItems = inject(WorkItemsApi);
  private readonly tasks = inject(TasksApi);
  protected readonly store = inject(CorrespondenceStore);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly TYPES = LETTER_TYPES;

  protected readonly picked = signal<LetterType | null>(null);
  protected readonly chosenDirection = signal<LetterDirection>('received');
  protected readonly subject = signal('');
  protected readonly party = signal('');
  protected readonly partyReference = signal('');
  protected readonly letterDate = signal('');
  protected readonly summary = signal('');
  protected readonly responsible = signal<PersonOption[]>([]);
  protected readonly item = signal<LetterItemPick | null>(null);
  protected readonly fromTask = signal<{ id: string; reference: string; title: string } | null>(null);
  protected readonly original = signal<LetterDetail | null>(null);
  protected readonly replyRequired = signal(false);
  protected readonly replyDueDate = signal('');
  protected readonly files = signal<ChosenFile[]>([]);
  /** The original, work item or task this letter was opened from: nothing is saved before it is known (it decides the confidentiality). */
  protected readonly context = signal<'ready' | 'loading' | 'failed'>('ready');
  protected readonly itemUnpicked = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** The saved letter: from here on only files are left to send. */
  protected readonly saved = signal<{ id: string; reference: string } | null>(null);

  protected readonly today = computed(() => this.store.meta()?.today ?? new Date().toISOString().slice(0, 10));
  protected readonly maxFiles = computed(() => this.store.meta()?.maxAttachments ?? 30);
  protected readonly direction = computed(() => { const t = this.picked(); return t ? directionOf(t, this.chosenDirection()) : null; });
  protected readonly partyLabel = computed(() => partyLabel(this.direction() ?? 'received'));
  protected readonly problems = computed(() => new Set(registerProblems({
    type: this.picked(), direction: this.chosenDirection(), subject: this.subject(), party: this.party(), letterDate: this.letterDate(),
    replyRequired: this.replyRequired(), replyDueDate: this.replyDueDate(),
  }, this.today())));
  protected readonly title = computed(() => {
    const o = this.original();
    return `correspondence.create.${!o ? 'title' : o.direction === 'sent' ? 'answerTitle' : 'replyTitle'}`;
  });
  protected readonly canSave = computed(() => !this.problems().size && !this.busy() && this.context() === 'ready' && !this.itemUnpicked());
  protected readonly failed = computed(() => this.files().filter((f) => f.state === 'failed').length);

  constructor() {
    void this.store.ensureMeta().then((m) => { if (!this.letterDate()) this.letterDate.set(m.today); }).catch(() => undefined);
    effect(() => {
      const [type, replyTo, workItem, task] = [this.type(), this.replyTo(), this.workItem(), this.task()];
      untracked(() => {
        if (LETTER_TYPES.includes(type as LetterType)) this.setType(type as LetterType);
        void this.loadContext(replyTo, workItem, task);
      });
    });
  }

  private async loadContext(replyTo?: string, workItem?: string, task?: string): Promise<void> {
    this.context.set(replyTo || workItem || task ? 'loading' : 'ready');
    try {
      if (replyTo) {
        const o = await firstValueFrom(this.api.get(replyTo));
        const kind = replyKind(o);
        this.original.set(o);
        this.chosenDirection.set(kind.direction);
        this.setType(kind.type);
        this.party.set(o.party);
        this.subject.set(this.language.t('correspondence.create.replySubject', { subject: o.subject }).slice(0, SUBJECT_MAX));
      } else if (task) {
        const t = await firstValueFrom(this.tasks.get(task));
        this.fromTask.set({ id: t.id, reference: t.reference, title: t.title });
        if (t.workItem) this.item.set({ id: t.workItem.id, reference: t.workItem.reference, title: t.workItem.title ?? null });
      } else if (workItem) {
        const w = (await firstValueFrom(this.workItems.get(workItem))).body;
        if (w) this.item.set({ id: w.id, reference: w.reference, title: w.title });
      }
      this.context.set('ready');
    } catch (e) {
      this.context.set('failed');
      this.error.set(errorMessage(this.language, e));
    }
  }

  protected setType(t: LetterType): void { this.picked.set(t); }
  protected toggleReply(on: boolean): void {
    this.replyRequired.set(on);
    if (on && !this.replyDueDate()) this.replyDueDate.set(this.store.meta()?.defaultReplyDate ?? '');
  }
  protected size(f: File): string { return formatBytes(f.size, this.language.lang()); }

  protected onPick(e: Event): void {
    const el = e.target as HTMLInputElement;
    const room = this.maxFiles() - this.files().length;
    const chosen = Array.from(el.files ?? []).slice(0, Math.max(0, room)).map((file): ChosenFile => ({ file, state: 'waiting', message: '' }));
    this.files.update((l) => [...l, ...chosen]);
    el.value = '';
  }
  protected removeFile(i: number): void { this.files.update((l) => l.filter((_, n) => n !== i)); }

  protected cancel(): void { if (this.inPanel()) this.panel.close(); else void this.router.navigate(['/correspondence']); }

  protected async save(): Promise<void> {
    const type = this.picked();
    const direction = this.direction();
    if (!type || !direction || !this.canSave()) return;
    const received = direction === 'received';
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(this.api.register({
        type, direction, subject: this.subject().trim(), party: this.party().trim(), partyReference: this.partyReference().trim() || null,
        letterDate: this.letterDate(), summary: this.summary().trim() || null, responsibleId: this.responsible()[0]?.user.id ?? this.auth.user()?.id ?? null,
        // A reply is always on its original's work item: the server fills it in.
        workItemId: this.original() ? null : this.item()?.id ?? null, taskId: this.original() ? null : this.fromTask()?.id ?? null,
        replyToId: this.original()?.id ?? null, replyRequired: received && this.replyRequired(),
        replyDueDate: received && this.replyRequired() ? this.replyDueDate() : null,
      }));
      this.saved.set({ id: r.id, reference: r.reference });
      await this.upload();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async retry(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    await this.upload();
    this.busy.set(false);
  }

  protected openLetter(): void {
    const s = this.saved();
    if (!s) return;
    this.store.notifyChanged(s.reference);
    if (this.inPanel()) this.panel.close();
    void this.router.navigate(['/correspondence', s.reference], { replaceUrl: !this.inPanel() });
  }

  /** Sends the files one after another, then opens the letter; with a failed file the form stays and names it. */
  private async upload(): Promise<void> {
    const s = this.saved();
    if (!s) return;
    for (const f of this.files().filter((x) => x.state !== 'done')) {
      this.patch(f.file, { state: 'uploading', message: '' });
      const message = await this.send(s.id, f.file);
      this.patch(f.file, message ? { state: 'failed', message } : { state: 'done' });
    }
    this.store.notifyChanged(s.reference);
    if (this.failed()) return;
    this.snack.open(this.language.t('correspondence.create.done', { reference: s.reference }), undefined, { duration: 6000 });
    this.openLetter();
  }

  /** The reason a file was not taken, or null when it was. */
  private async send(id: string, file: File): Promise<string | null> {
    try {
      const done = (await firstValueFrom(this.api.upload(id, file, null).pipe(filter((e) => e.type === HttpEventType.Response)))) as HttpResponse<UploadResult>;
      const refused = done.body?.rejected[0];
      if (!refused) return null;
      return this.language.has(`errors.${refused.code}`) ? this.language.t(`errors.${refused.code}`) : refused.message;
    } catch (e) {
      return errorMessage(this.language, e);
    }
  }

  private patch(file: File, p: Partial<ChosenFile>): void { this.files.update((l) => l.map((x) => (x.file === file ? { ...x, ...p } : x))); }
}
