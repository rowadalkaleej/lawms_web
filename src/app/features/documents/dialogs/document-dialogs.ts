import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate, isolateLtr } from '../../../core/util/format';
import { PersonComponent, personName } from '../../work-items/shared/chips';
import { formatBytes } from '../../work-items/shared/files';
import {
  DOCUMENT_LIMITS, DocumentAudience, DocumentDeletePreview, DocumentDetail, DocumentRecordPick, DocumentVersion, PersonOption,
} from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { DocumentsStore } from '../data/documents.store';
import { AudienceRecord, DocumentAudienceComponent, audienceAnswer } from '../shared/document-audience.component';
import { DocumentPreviewDialogComponent, downloadVersion } from '../shared/document-preview.component';
import { audienceAnswered, isConflict, isPreviewed, outdatedVersion, titleOk } from '../shared/document-rules';
import { DocumentFileFieldComponent, runUpload } from '../shared/file-field.component';
import { DocumentRecordPickerComponent } from '../shared/record-picker.component';

const COMMON = [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe];
const STYLES = `
  mat-form-field { width: 100%; }
  .col { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
  .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0; line-height: 1.7; }
  .warn { padding: 10px 12px; border-radius: 12px; background: #fff8ef; border: 1px solid #f6d8b5; color: var(--lawms-orange-text); font-size: 13.5px; line-height: 1.7; }
  .warn button { margin-top: 6px; }
  .danger { --mat-button-filled-container-color: var(--lawms-red-text); }
  .gap { margin-inline-end: 6px; }
`;
const reasonOk = (text: string) => text.trim().length >= DOCUMENT_LIMITS.reasonMin;

/** Shared busy / error handling of the document dialogs. */
abstract class DocumentDialogBase {
  protected readonly doc = inject<DocumentDetail>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<unknown, boolean>>(MatDialogRef);
  protected readonly language = inject(LanguageService);
  protected readonly api = inject(DocumentsApi);
  protected readonly me = inject(AuthStore).user()?.id ?? '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** Someone else changed the document: the page behind the dialog is out of date, also when the dialog is cancelled. */
  readonly conflict = signal(false);

  protected async save(call: () => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(call(), { defaultValue: null });
      this.ref.close(true);
    } catch (e) {
      if (isConflict(e)) this.conflict.set(true);
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** The people named on the document, as picker rows. */
const named = (d: DocumentDetail): PersonOption[] => d.people.map((user) => ({ user, jobTitleEn: null, jobTitleAr: null, isAvailable: true }));
/** Its record, when this person can open it. */
const recordOf = (d: DocumentDetail): AudienceRecord | null =>
  d.link?.kind && d.link.id && d.link.reference ? { kind: d.link.kind, id: d.link.id, reference: d.link.reference } : null;

/**
 * New version (06-frontend §2). When someone added a version in the meantime, the dialog keeps the file, says who added which version and
 * lets the person look at it; sending again then builds on that version.
 */
@Component({
  selector: 'lawms-document-version-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, IconComponent, DocumentFileFieldComponent],
  template: `
    <h2 mat-dialog-title>{{ 'documents.dialog.add_version.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint" data-testid="next-version">{{ 'documents.dialog.add_version.next' | t: { n: basedOn() + 1 } }}</p>
      @if (outdated(); as o) {
        <div class="warn" role="alert" data-testid="version-outdated">{{ o.name ? language.t('documents.dialog.add_version.outdated', { name: o.name, n: o.number }) : language.t('documents.dialog.add_version.outdatedUnnamed', { n: o.number }) }}
          {{ 'documents.dialog.add_version.outdatedHint' | t }}
          @if (newer(); as v) { <div><button mat-stroked-button type="button" (click)="look(v)" data-testid="version-look"><lawms-icon [name]="previewed(v) ? 'eye' : 'download'" [size]="15" class="gap" />{{ 'documents.dialog.add_version.look' | t: { n: v.number } }}</button></div> }
        </div>
      }
      <lawms-document-file [(file)]="file" [limits]="store.meta()?.limits ?? null" [progress]="progress()" />
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'documents.fields.note' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="2" [maxlength]="LIMITS.noteMax" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="version-note"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert" data-testid="version-error">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !file()" (click)="ok()" data-testid="version-save">{{ 'documents.dialog.add_version.confirm' | t: { n: basedOn() + 1 } }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentVersionDialogComponent extends DocumentDialogBase {
  protected readonly LIMITS = DOCUMENT_LIMITS;
  protected readonly store = inject(DocumentsStore);
  private readonly dialog = inject(MatDialog);
  private readonly destroy = inject(DestroyRef);
  protected readonly file = signal<File | null>(null);
  protected readonly note = signal('');
  protected readonly progress = signal<number | null>(null);
  /** The newest version the person knows about, withdrawn ones included. */
  protected readonly basedOn = signal(this.doc.lastNumber);
  /** Set when someone was faster; the page behind the dialog is out of date from then on. */
  readonly outdated = signal<{ number: number; name: string | null } | null>(null);
  /** A file was sent: closing the dialog now does not say whether the server stored it. */
  readonly sent = signal(false);
  protected readonly newer = signal<DocumentVersion | null>(null);

  protected previewed(v: DocumentVersion): boolean { return isPreviewed(v); }

  protected async ok(): Promise<void> {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.sent.set(true);
    this.error.set('');
    try {
      const r = await runUpload(this.api.addVersion(this.doc.id, this.basedOn(), this.note().trim() || null, file), this.destroy, (n) => this.progress.set(n));
      if (r) this.ref.close(true);
    } catch (e) {
      const o = outdatedVersion(e);
      if (o) await this.meantime(o);
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.progress.set(null);
      this.busy.set(false);
    }
  }

  protected look(version: DocumentVersion): void {
    const data = { documentId: this.doc.id, reference: this.doc.reference, version };
    if (isPreviewed(version)) this.dialog.open(DocumentPreviewDialogComponent, { data, width: '960px', maxWidth: '96vw' });
    else downloadVersion(this.api, data).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  private async meantime(o: { number: number; name: string | null }): Promise<void> {
    const now = await firstValueFrom(this.api.get(this.doc.reference)).catch(() => null);
    const version = now?.versions.find((v) => v.number === o.number);
    this.newer.set(version?.canDownload ? version : null);
    this.basedOn.set(o.number);
    this.outdated.set(o);
  }
}

/** Title, category and description. */
@Component({
  selector: 'lawms-document-edit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'documents.dialog.edit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'documents.fields.title' | t }}</mat-label>
        <input matInput required [maxlength]="LIMITS.titleMax" [ngModel]="title()" (ngModelChange)="title.set($event)" data-testid="edit-title" /></mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'documents.fields.category' | t }}</mat-label>
        <mat-select required [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)" data-testid="edit-category">
          @for (c of categories(); track c.id) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> }
        </mat-select></mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'documents.fields.description' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="4" [maxlength]="LIMITS.descriptionMax" [ngModel]="description()" (ngModelChange)="description.set($event)" data-testid="edit-description"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="ok()" data-testid="edit-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentEditDialogComponent extends DocumentDialogBase {
  protected readonly LIMITS = DOCUMENT_LIMITS;
  private readonly store = inject(DocumentsStore);
  protected readonly title = signal(this.doc.title);
  protected readonly categoryId = signal(this.doc.category?.id ?? '');
  protected readonly description = signal(this.doc.description ?? '');
  /** Active values, and the document's own when an administrator switched it off since. */
  protected readonly categories = computed(() => {
    const active = this.store.meta()?.categories ?? [];
    const own = this.doc.category;
    return own && !active.some((c) => c.id === own.id) ? [own, ...active] : active;
  });
  protected valid(): boolean { return titleOk(this.title()) && !!this.categoryId(); }
  protected ok(): void {
    void this.save(() => this.api.update(this.doc.id, {
      title: this.title().trim(), categoryId: this.categoryId(), description: this.description().trim() || null, version: this.doc.version,
    }));
  }
}

/** Link to one record, once (03-design §7). A restricted record makes the document restricted, so it asks who the document is for (LK5). */
@Component({
  selector: 'lawms-document-link-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, DocumentRecordPickerComponent, DocumentAudienceComponent],
  template: `
    <h2 mat-dialog-title>{{ 'documents.dialog.link.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'documents.dialog.link.body' | t }}</p>
      <lawms-document-record-picker [(record)]="record" [(unpicked)]="unpicked" [optional]="false" testId="link-record" />
      @if (record()) {
        @if (asks()) { <div class="warn" data-testid="link-restricts">{{ 'documents.dialog.link.restricts' | t }}</div> }
        @else if (staysRestricted) { <p class="hint">{{ 'documents.dialog.link.staysRestricted' | t }}</p> }
        @if (!staysRestricted) { <lawms-document-audience [documentId]="doc.id" [level]="asks() ? 'restricted' : 'internal'" [record]="record()" [locked]="locked" [(audience)]="audience" [(people)]="people" [(onlyMe)]="onlyMe" /> }
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="ok()" data-testid="link-save">{{ 'documents.actions.link' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentLinkDialogComponent extends DocumentDialogBase {
  protected readonly record = signal<DocumentRecordPick | null>(null);
  protected readonly unpicked = signal(false);
  protected readonly audience = signal<DocumentAudience | null>(null);
  protected readonly people = signal<PersonOption[]>(named(this.doc));
  protected readonly onlyMe = signal(false);
  protected readonly locked = this.doc.createdBy ? [this.doc.createdBy.id] : [];
  /** Already restricted: it stays for the people named on it. */
  protected readonly staysRestricted = this.doc.ownConfidentiality === 'restricted';
  protected readonly asks = computed(() => this.record()?.level === 'restricted' && !this.staysRestricted);

  protected valid(): boolean {
    return !!this.record() && !this.unpicked() && (!this.asks() || audienceAnswered(audienceAnswer(this.audience(), this.people(), this.onlyMe(), this.me)));
  }
  protected ok(): void {
    const r = this.record();
    if (!r) return;
    const who = this.asks() ? { audience: this.audience(), people: this.people().map((p) => p.user.id), onlyMe: this.onlyMe() } : {};
    void this.save(() => this.api.link(this.doc.id, { linkKind: r.kind, linkId: r.id, version: this.doc.version, ...who }));
  }
}

/** The named people, and on a restricted document whether the record's people open it too. Only the department manager removes who added it. */
@Component({
  selector: 'lawms-document-people-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, DocumentAudienceComponent],
  template: `
    <h2 mat-dialog-title>{{ 'documents.dialog.change_people.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ (restricted ? 'documents.dialog.change_people.body' : 'documents.dialog.change_people.internalBody') | t }}</p>
      <lawms-document-audience [documentId]="doc.id" level="restricted" [record]="restricted ? record : null" [hiddenRecord]="keepsRecord" [askOnlyMe]="false" [locked]="locked"
        [(audience)]="audience" [(people)]="people" [showWho]="restricted" />
      @if (removesCreator()) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'documents.dialog.change_people.reason' | t }}</mat-label>
          <textarea matInput rows="2" [maxlength]="LIMITS.reasonMax" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="people-reason"></textarea></mat-form-field>
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="ok()" data-testid="people-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentPeopleDialogComponent extends DocumentDialogBase {
  protected readonly LIMITS = DOCUMENT_LIMITS;
  protected readonly restricted = this.doc.ownConfidentiality === 'restricted';
  protected readonly record = recordOf(this.doc);
  /** On a record this person can't open, "the record's people" can be kept or given up, not chosen anew. */
  protected readonly keepsRecord = this.restricted && !!this.doc.link?.hidden && this.doc.audience === 'record';
  protected readonly locked = this.doc.createdBy && !inject(AuthStore).has(P.records.fullAccess) ? [this.doc.createdBy.id] : [];
  protected readonly audience = signal<DocumentAudience | null>(this.restricted ? this.doc.audience : 'named');
  protected readonly people = signal<PersonOption[]>(named(this.doc));
  protected readonly reason = signal('');
  protected readonly removesCreator = computed(() => {
    const creator = this.doc.createdBy?.id;
    return !!creator && this.doc.people.some((p) => p.id === creator) && !this.people().some((p) => p.user.id === creator);
  });
  private readonly dirty = computed(() => {
    const ids = (l: string[]) => [...l].sort().join();
    return ids(this.people().map((p) => p.user.id)) !== ids(this.doc.people.map((p) => p.id)) || (this.restricted && this.audience() !== this.doc.audience);
  });

  protected valid(): boolean {
    return this.dirty() && !!this.audience() && (this.people().length > 0 || (this.restricted && this.audience() === 'record')) && (!this.removesCreator() || reasonOk(this.reason()));
  }
  protected ok(): void {
    void this.save(() => this.api.setPeople(this.doc.id, {
      // On an internal document nobody is singled out: the API keeps "record" there.
      audience: this.restricted ? this.audience() ?? 'named' : 'record', people: this.people().map((p) => p.user.id), reason: this.removesCreator() ? this.reason().trim() : null,
      version: this.doc.version,
    }));
  }
}

/** Internal → restricted asks who it is for; restricted → internal needs a reason (03-design §4). */
@Component({
  selector: 'lawms-document-level-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, DocumentAudienceComponent],
  template: `
    <h2 mat-dialog-title>{{ (raising ? 'documents.actions.make_restricted' : 'documents.actions.make_internal') | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ (raising ? 'documents.dialog.change_level.raise' : 'documents.dialog.change_level.lower') | t }}</p>
      <lawms-document-audience [documentId]="doc.id" [level]="raising ? 'restricted' : 'internal'" [record]="record" [hiddenRecord]="!!doc.link?.hidden" [locked]="locked" [(audience)]="audience" [(people)]="people" [(onlyMe)]="onlyMe" />
      @if (!raising) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
          <textarea matInput rows="2" [maxlength]="LIMITS.reasonMax" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="level-reason"></textarea></mat-form-field>
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="ok()" data-testid="level-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentLevelDialogComponent extends DocumentDialogBase {
  protected readonly LIMITS = DOCUMENT_LIMITS;
  protected readonly raising = this.doc.ownConfidentiality === 'internal';
  protected readonly record = recordOf(this.doc);
  protected readonly locked = this.doc.createdBy ? [this.doc.createdBy.id] : [];
  protected readonly audience = signal<DocumentAudience | null>(null);
  protected readonly people = signal<PersonOption[]>(named(this.doc));
  protected readonly onlyMe = signal(false);
  protected readonly reason = signal('');

  protected valid(): boolean {
    return this.raising ? audienceAnswered(audienceAnswer(this.audience(), this.people(), this.onlyMe(), this.me)) : reasonOk(this.reason());
  }
  protected ok(): void {
    void this.save(() => this.api.changeLevel(this.doc.id, this.raising
      ? { confidentiality: 'restricted', audience: this.audience(), people: this.people().map((p) => p.user.id), onlyMe: this.onlyMe(), reason: null, version: this.doc.version }
      : { confidentiality: 'internal', reason: this.reason().trim(), version: this.doc.version }));
  }
}

/** Who a restricted document is for. The department manager is always added at the end, so nobody is surprised (09 FA5). */
@Component({
  selector: 'lawms-document-who-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, TranslatePipe, PersonComponent],
  template: `
    <h2 mat-dialog-title>{{ 'documents.people.title' | t }}</h2>
    <mat-dialog-content>
      <ul data-testid="document-people">
        @for (p of doc.people; track p.id) { <li><lawms-wi-person [user]="p" [size]="32" [sub]="p.id === doc.createdBy?.id ? ('documents.people.addedIt' | t) : ''" /></li> }
        @if (doc.audience === 'record' && doc.link) { <li class="more">{{ recordText }}</li> }
        <li class="more">{{ 'documents.people.manager' | t }}</li>
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button type="button" mat-dialog-close>{{ 'common.close' | t }}</button></mat-dialog-actions>`,
  styles: `ul { list-style: none; margin: 0; padding: 0; } li { padding: 8px 0; border-bottom: 1px solid var(--lawms-line); } li:last-child { border-bottom: 0; } .more { color: var(--lawms-muted); font-size: 14px; }`,
})
export class DocumentWhoDialogComponent {
  protected readonly doc = inject<DocumentDetail>(MAT_DIALOG_DATA);
  private readonly language = inject(LanguageService);
  protected readonly recordText = this.doc.link?.reference
    ? this.language.t('documents.people.record', { reference: isolateLtr(this.doc.link.reference) }) : this.language.t('documents.people.recordHidden');
}

/** Delete an archived document for good (03-design §9): what is destroyed, the hold or date that stops it, reason, reference and password. */
@Component({
  selector: 'lawms-document-delete-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, IconComponent],
  template: `
    <h2 mat-dialog-title>{{ 'documents.dialog.delete.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      @if (preview(); as p) {
        <p class="hint" data-testid="delete-preview">{{ 'documents.dialog.delete.body' | t: { versions: p.versions, size: size(p.sizeBytes) } }}</p>
        @if (blocked(); as b) { <div class="lawms-alert warn" role="alert" data-testid="delete-blocked"><lawms-icon [name]="p.legalHold ? 'lock' : 'clock'" [size]="16" /><span>{{ b }}</span></div> }
        @else {
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
            <textarea matInput rows="2" [maxlength]="LIMITS.reasonMax" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="delete-reason"></textarea></mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ typeReference }}</mat-label>
            <input matInput class="ltr" autocomplete="off" [ngModel]="confirm()" (ngModelChange)="confirm.set($event)" data-testid="delete-reference" /></mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.delete.password' | t }}</mat-label>
            <input matInput type="password" autocomplete="current-password" [ngModel]="password()" (ngModelChange)="password.set($event)" data-testid="delete-password" /></mat-form-field>
        }
      } @else if (!error()) { <p class="hint">{{ 'common.loading' | t }}</p> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="danger" type="button" [disabled]="busy() || !ready()" (click)="ok()" data-testid="delete-confirm"><lawms-icon name="trash" [size]="16" class="gap" />{{ 'documents.dialog.delete.confirm' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class DocumentDeleteDialogComponent extends DocumentDialogBase {
  protected readonly LIMITS = DOCUMENT_LIMITS;
  protected readonly preview = signal<DocumentDeletePreview | null>(null);
  protected readonly reason = signal('');
  protected readonly confirm = signal('');
  protected readonly password = signal('');
  protected readonly typeReference = this.language.t('workItems.delete.typeReference', { reference: isolateLtr(this.doc.reference) });
  /** Why it can't be deleted now: a legal hold stops everyone (LH3), and so do the days after archiving. */
  protected readonly blocked = computed(() => {
    const p = this.preview();
    if (!p) return null;
    const date = (d: string) => formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang());
    if (p.legalHold) return this.language.t('documents.dialog.delete.held', { name: personName(this.language, p.legalHold.by), date: date(p.legalHold.atUtc), reason: p.legalHold.reason ?? '' });
    return new Date(`${p.deleteAvailableFrom}T00:00:00`).getTime() > Date.now() ? this.language.t('documents.dialog.delete.from', { date: date(p.deleteAvailableFrom) }) : null;
  });

  constructor() {
    super();
    firstValueFrom(this.api.deletePreview(this.doc.id)).then((p) => this.preview.set(p)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected size(bytes: number): string { return formatBytes(bytes, this.language.lang()); }
  protected ready(): boolean {
    return !!this.preview() && !this.blocked() && reasonOk(this.reason()) && this.confirm().trim().toUpperCase() === this.doc.reference.toUpperCase() && !!this.password();
  }
  protected async ok(): Promise<void> {
    await this.save(() => this.api.delete(this.doc.id, { confirmReference: this.confirm().trim(), password: this.password(), reason: this.reason().trim() }));
    this.password.set('');
  }
}
