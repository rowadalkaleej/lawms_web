import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { IconComponent } from '../../../core/ui/icon.component';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { candidateLoads } from '../../kpis/data/candidate-loads';
import { PRIORITIES } from '../../tasks/data/task.models';
import { TasksStore } from '../../tasks/data/tasks.store';
import { CorrespondenceApi } from '../data/correspondence.api';
import { LetterDetail, PersonOption } from '../data/correspondence.models';
import { CorrespondenceStore } from '../data/correspondence.store';
import { LetterItemPick, LetterItemPickerComponent } from '../shared/item-picker.component';
import { asksFinalAnswer, partyLabel, reopenProblem } from '../shared/letter-rules';

const COMMON = [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe];
const STYLES = `
  mat-form-field { width: 100%; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .col { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
  .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0; line-height: 1.7; }
  .warn { padding: 10px 12px; border-radius: 12px; background: #fff8ef; border: 1px solid #f6d8b5; color: var(--lawms-orange-text); font-size: 13.5px; line-height: 1.7; }
  .check { display: inline-flex; align-items: flex-start; gap: 8px; font-size: 14.5px; line-height: 1.6; }
  .check input { margin-top: 5px; }
  .choice { display: flex; gap: 8px; flex-wrap: wrap; }
  .choice button { all: unset; cursor: pointer; padding: 10px 16px; border-radius: 12px; border: 1px solid #c9d3e3; font-size: 14.5px; display: inline-flex; gap: 6px; align-items: center; }
  .choice button.on { border-color: var(--lawms-navy); background: #eef4fc; color: var(--lawms-navy); font-weight: 600; }
  .choice button.on.ret { border-color: var(--lawms-orange); background: #fff3e8; color: var(--lawms-orange-text); }
  .choice button:focus-visible { outline: 3px solid var(--lawms-sky); }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
`;

/** People who must join a restricted work item first: null for other errors, else whether the caller may add them by confirming. */
export function peopleNeedItem(e: unknown): { canAdd: boolean } | null {
  return e instanceof ApiError && ['Correspondence.PeopleNeedItem', 'Task.PersonNotOnItem'].includes(e.code) ? { canAdd: e.extras['canAdd'] === true } : null;
}

/** Shared busy / error / confirm-to-add handling of the letter dialogs. */
abstract class LetterDialogBase {
  protected readonly language = inject(LanguageService);
  protected readonly api = inject(CorrespondenceApi);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly confirmAdd = signal(false);
  protected abstract close(result: unknown): void;

  protected async save(call: (confirm: boolean) => Observable<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(call(this.confirmAdd()));
      this.close(r ?? true);
    } catch (e) {
      if (peopleNeedItem(e)?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Submit for approval: one approver out of the people who may approve this letter. The department manager's own letters need none. */
@Component({
  selector: 'lawms-letter-submit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.submit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      @if (canSkip) {
        <p class="hint" data-testid="by-default">{{ 'correspondence.dialog.submit.byDefault' | t }}</p>
        <label class="check"><input type="checkbox" [ngModel]="ask()" (ngModelChange)="ask.set($event)" data-testid="ask-anyway" />{{ 'correspondence.dialog.submit.askAnyway' | t }}</label>
      }
      @if (ask()) { <p class="hint">{{ 'correspondence.dialog.submit.body' | t }}</p> }
      @if (!ask()) {} @else if (approvers(); as list) {
        @if (list.length) {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'correspondence.fields.approver' | t }}</mat-label>
            <mat-select [ngModel]="approverId()" (ngModelChange)="approverId.set($event)" data-testid="letter-approver">
              @for (p of list; track p.user.id) { <mat-option [value]="p.user.id">{{ person(p) }}@if (!p.isAvailable) { · {{ 'availability.away' | t }} }</mat-option> }
            </mat-select>
          </mat-form-field>
        } @else { <div class="warn" data-testid="no-approvers">{{ 'correspondence.dialog.submit.none' | t }}</div> }
      } @else if (!error()) { <p class="hint">{{ 'common.loading' | t }}</p> }
      @if (!letter.attachmentsCount) { <div class="warn">{{ 'errors.Correspondence.FileRequired' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || (ask() && !approverId()) || !letter.attachmentsCount" (click)="ok()" data-testid="submit-confirm">{{ 'correspondence.actions.submit' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterSubmitDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterSubmitDialogComponent>);
  protected readonly approvers = signal<PersonOption[] | null>(null);
  protected readonly approverId = signal('');
  protected readonly canSkip = inject(AuthStore).has(P.records.fullAccess);
  /** Ask someone: always, except for the department manager, who may still choose to. */
  protected readonly ask = signal(!this.canSkip);

  constructor() {
    super();
    firstValueFrom(this.api.approvers(this.letter.id)).then((list) => {
      if (list.length === 1) this.approverId.set(list[0].user.id);
      this.approvers.set(list);
    }).catch((e) => this.error.set(errorMessage(this.language, e)));
  }
  protected person(p: PersonOption): string { return this.language.pick(p.user.fullNameAr, p.user.fullNameEn); }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void { void this.save(() => this.api.submit(this.letter.id, this.ask() ? this.approverId() : null, this.letter.version)); }
}

export interface LetterDecideData { letter: LetterDetail; decision: 'approve' | 'return'; }

/** Approve, or return with a note. Phones open the same form as a bottom sheet. */
@Component({
  selector: 'lawms-letter-decide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, IconComponent],
  template: `
    <h2 mat-dialog-title class="t">{{ 'correspondence.decide.title' | t }}</h2>
    <div class="body col">
      <p class="hint"><b class="ltr">{{ data.letter.reference }}</b> · {{ data.letter.subject }}</p>
      <div class="choice" role="radiogroup" [attr.aria-label]="'correspondence.decide.title' | t">
        <button type="button" role="radio" [class.on]="decision() === 'approve'" [attr.aria-checked]="decision() === 'approve'" (click)="decision.set('approve')" data-testid="decide-approve"><lawms-icon name="check" [size]="16" />{{ 'correspondence.actions.approve' | t }}</button>
        <button type="button" role="radio" class="ret" [class.on]="decision() === 'return'" [attr.aria-checked]="decision() === 'return'" (click)="decision.set('return')" data-testid="decide-return"><lawms-icon name="undo" [size]="16" />{{ 'correspondence.actions.return' | t }}</button>
      </div>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'correspondence.decide.note' | t }}@if (decision() !== 'return') { ({{ 'common.optional' | t }})}</mat-label>
        <textarea matInput rows="3" maxlength="2000" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="decide-note"></textarea>
        @if (decision() === 'return') { <mat-hint>{{ 'correspondence.decide.noteHint' | t }}</mat-hint> }
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <div class="row">
        <button mat-button type="button" (click)="close(false)">{{ 'common.cancel' | t }}</button>
        <button mat-flat-button type="button" [disabled]="busy() || (decision() === 'return' && note().trim().length < 2)" (click)="ok()" data-testid="decide-confirm">{{ 'correspondence.actions.' + decision() | t }}</button>
      </div>
    </div>`,
  styles: STYLES + `
    :host { display: block; } .t { margin: 0; padding: 20px 24px 0; } .body { padding: 12px 24px 20px; }
    .row { display: flex; justify-content: flex-end; gap: 8px; }
  `,
})
export class LetterDecideComponent extends LetterDialogBase {
  private readonly dialogRef = inject(MatDialogRef<LetterDecideComponent>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<LetterDecideComponent>, { optional: true });
  protected readonly data: LetterDecideData = inject<LetterDecideData>(MAT_DIALOG_DATA, { optional: true }) ?? inject<LetterDecideData>(MAT_BOTTOM_SHEET_DATA);
  protected readonly decision = signal<'approve' | 'return'>(this.data.decision);
  protected readonly note = signal('');
  protected close(r: unknown): void { if (this.dialogRef) this.dialogRef.close(r); else this.sheetRef?.dismiss(r); }
  protected ok(): void {
    const l = this.data.letter;
    void this.save(() => this.api.decide(l.id, this.decision(), this.note().trim() || null, l.version));
  }
}

/** Mark as sent: the date, and on a reply whether it is the final answer (Q12). */
@Component({
  selector: 'lawms-letter-sent-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.mark_sent.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'correspondence.dialog.mark_sent.body' | t }}</p>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.sentOn' | t }}</mat-label>
        <input matInput type="date" [max]="today" [(ngModel)]="sentOn" data-testid="sent-date" /></mat-form-field>
      @if (asksFinal) {
        <label class="check"><input type="checkbox" [(ngModel)]="finalAnswer" data-testid="final-answer" /><span>{{ 'correspondence.dialog.mark_sent.final' | t }} <b class="ltr">{{ letter.replyTo?.reference }}</b></span></label>
        <p class="hint">{{ (finalAnswer ? 'correspondence.dialog.mark_sent.finalOn' : 'correspondence.dialog.mark_sent.finalOff') | t }}</p>
      }
      @if (!letter.attachmentsCount) { <div class="warn">{{ 'errors.Correspondence.FileRequired' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !letter.attachmentsCount" (click)="ok()" data-testid="sent-confirm">{{ 'correspondence.actions.mark_sent' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterSentDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterSentDialogComponent>);
  protected readonly today = inject(CorrespondenceStore).meta()?.today ?? new Date().toISOString().slice(0, 10);
  protected readonly asksFinal = asksFinalAnswer(this.letter);
  protected sentOn = this.today;
  protected finalAnswer = true;
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save(() => this.api.markSent(this.letter.id, this.sentOn || null, this.asksFinal ? this.finalAnswer : null, this.letter.version));
  }
}

/** Edit what was registered: subject, other party, their reference, date, summary. */
@Component({
  selector: 'lawms-letter-edit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.edit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.subject' | t }}</mat-label>
        <input matInput required maxlength="200" [(ngModel)]="subject" data-testid="edit-subject" /></mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ party_ | t }}</mat-label>
        <input matInput required maxlength="200" [(ngModel)]="party" data-testid="edit-party" /></mat-form-field>
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.partyReference' | t }} ({{ 'common.optional' | t }})</mat-label>
          <input matInput dir="ltr" maxlength="100" [(ngModel)]="partyReference" /></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.letterDate' | t }}</mat-label>
          <input matInput required type="date" [(ngModel)]="letterDate" /></mat-form-field>
      </div>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.summary' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="4" maxlength="5000" [(ngModel)]="summary"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || subject.trim().length < 3 || party.trim().length < 2 || !letterDate" (click)="ok()" data-testid="edit-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterEditDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterEditDialogComponent>);
  protected readonly party_ = partyLabel(this.letter.direction);
  protected subject = this.letter.subject;
  protected party = this.letter.party;
  protected partyReference = this.letter.partyReference ?? '';
  protected letterDate = this.letter.letterDate;
  protected summary = this.letter.summary ?? '';
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save(() => this.api.update(this.letter.id, {
      subject: this.subject.trim(), party: this.party.trim(), partyReference: this.partyReference.trim() || null, letterDate: this.letterDate,
      summary: this.summary.trim() || null, version: this.letter.version,
    }));
  }
}

/** Set, move or clear the reply date. Changing a date that is already set needs a reason (CR14). */
@Component({
  selector: 'lawms-letter-deadline-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.change_deadline.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <label class="check"><input type="checkbox" [(ngModel)]="required" data-testid="deadline-required" /><span>{{ 'correspondence.fields.replyRequired' | t }}</span></label>
      @if (required) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.replyDueDate' | t }}</mat-label>
          <input matInput type="date" [min]="letter.letterDate" [(ngModel)]="date" data-testid="deadline-date" /></mat-form-field>
      }
      @if (needsReason) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
          <textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason" data-testid="deadline-reason"></textarea></mat-form-field>
      }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !valid()" (click)="ok()" data-testid="deadline-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterDeadlineDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterDeadlineDialogComponent>);
  protected readonly needsReason = !!this.letter.reply.dueDate;
  protected required = true;
  protected date = this.letter.reply.dueDate ?? inject(CorrespondenceStore).meta()?.defaultReplyDate ?? '';
  protected reason = '';
  protected valid(): boolean {
    const due = this.required ? this.date : null;
    return due !== '' && due !== this.letter.reply.dueDate && (!due || due >= this.letter.letterDate) && (!this.needsReason || this.reason.trim().length >= 3);
  }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save(() => this.api.replyDeadline(this.letter.id, this.required, this.required ? this.date : null, this.reason.trim() || null, this.letter.version));
  }
}

/** Reopen: a reason, and a new reply date unless no reply is needed (D2). A letter we sent waits for no reply from us. */
@Component({
  selector: 'lawms-letter-reopen-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.reopen.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'correspondence.dialog.reopen.body' | t }}</p>
      <label class="check"><input type="checkbox" [(ngModel)]="noReply" data-testid="reopen-no-reply" /><span>{{ 'correspondence.noReplyNeeded' | t }}</span></label>
      @if (!noReply) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'correspondence.fields.replyDueDate' | t }}</mat-label>
          <input matInput type="date" [min]="today" [(ngModel)]="date" data-testid="reopen-date" /></mat-form-field>
      }
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
        <textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason" data-testid="reopen-reason"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || blocked()" (click)="ok()" data-testid="reopen-save">{{ 'correspondence.actions.reopen' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterReopenDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterReopenDialogComponent>);
  private readonly meta = inject(CorrespondenceStore).meta();
  protected readonly today = this.meta?.today ?? new Date().toISOString().slice(0, 10);
  protected noReply = !this.letter.reply.required;
  protected date = this.meta?.defaultReplyDate ?? '';
  protected reason = '';
  protected blocked(): boolean { return reopenProblem({ reason: this.reason, noReply: this.noReply, date: this.date }, this.today); }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void { void this.save(() => this.api.reopen(this.letter.id, this.reason.trim(), this.noReply ? null : this.date, this.letter.version)); }
}

/** Give the letter to someone else, with a reason. */
@Component({
  selector: 'lawms-letter-responsible-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.change_responsible.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <lawms-wi-person-picker [max]="1" label="correspondence.fields.responsible" permission="correspondence.create" [(selected)]="picked" testId="new-responsible" />
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
        <textarea matInput rows="2" maxlength="1000" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="responsible-reason"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !picked().length || reason().trim().length < 3" (click)="ok()" data-testid="responsible-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterResponsibleDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterResponsibleDialogComponent>);
  protected readonly picked = signal<PersonOption[]>([]);
  protected readonly reason = signal('');
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    const id = this.picked()[0]?.user.id;
    if (id) void this.save(() => this.api.responsible(this.letter.id, id, this.reason().trim(), this.letter.version));
  }
}

/** Put the letter on a work item, once. Its replies go with it. */
@Component({
  selector: 'lawms-letter-link-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, LetterItemPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.link.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'correspondence.dialog.link.body' | t }}</p>
      <lawms-letter-item-picker [item]="item()" (itemChange)="pick($event)" [optional]="false" testId="link-item" />
      @if (confirmAdd()) { <div class="warn" data-testid="link-confirm-add">{{ 'correspondence.dialog.link.addPeople' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !item()" (click)="ok()" data-testid="link-save">{{ (confirmAdd() ? 'correspondence.dialog.link.addAndLink' : 'correspondence.actions.link') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterLinkDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterLinkDialogComponent>);
  protected readonly item = signal<LetterItemPick | null>(null);
  protected pick(i: LetterItemPick | null): void { this.item.set(i); this.confirmAdd.set(false); this.error.set(''); }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    const i = this.item();
    if (i) void this.save((c) => this.api.link(this.letter.id, i.id, null, this.letter.version, c));
  }
}

/** A follow-up task: on the letter's work item when that is open, else on another open restricted one (CR15). */
@Component({
  selector: 'lawms-letter-follow-up-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent, LetterItemPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'correspondence.dialog.create_follow_up.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.title' | t }}</mat-label>
        <input matInput required maxlength="200" [ngModel]="title()" (ngModelChange)="title.set($event)" data-testid="followup-title" /></mat-form-field>
      <lawms-letter-item-picker [item]="item()" (itemChange)="pick($event)" [(unpicked)]="unpicked" [optional]="false" testId="followup-item" />
      @if (itemFinished) { <p class="hint" data-testid="followup-finished">{{ 'correspondence.dialog.create_follow_up.finished' | t }} <b class="ltr">{{ letter.workItem?.reference }}</b></p> }
      <p class="hint">{{ 'correspondence.dialog.create_follow_up.needsItem' | t }}</p>
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.type' | t }}</mat-label>
          <mat-select [ngModel]="typeId()" (ngModelChange)="typeId.set($event)">@for (c of tasks.meta()?.types ?? []; track c.id) { @if (c.isActive) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> } }</mat-select></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.priority' | t }}</mat-label>
          <mat-select [ngModel]="priority()" (ngModelChange)="priority.set($event)">@for (p of PRIORITIES; track p) { <mat-option [value]="p">{{ 'workItems.priority.' + p | t }}</mat-option> }</mat-select></mat-form-field>
      </div>
      <lawms-wi-person-picker [max]="1" label="tasks.fields.assignee" permission="tasks.read" [(selected)]="assignee" [loads]="loads()" testId="followup-assignee" />
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.dueDate' | t }} ({{ 'common.optional' | t }})</mat-label>
        <input matInput type="date" [ngModel]="dueDate()" (ngModelChange)="dueDate.set($event)" /></mat-form-field>
      @if (confirmAdd()) { <div class="warn">{{ 'correspondence.dialog.create_follow_up.addPeople' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || title().trim().length < 3 || !item() || unpicked()" (click)="ok()" data-testid="followup-create">{{ (confirmAdd() ? 'correspondence.dialog.create_follow_up.addAndCreate' : 'correspondence.actions.create_follow_up') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class LetterFollowUpDialogComponent extends LetterDialogBase {
  protected readonly letter = inject<LetterDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<LetterFollowUpDialogComponent>);
  protected readonly tasks = inject(TasksStore);
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly itemFinished = !!this.letter.workItem && ['closed', 'cancelled'].includes(this.letter.workItem.status);
  /** The reference, not the subject: the task is seen by the people of its own work item. */
  protected readonly title = signal(this.language.t('correspondence.dialog.create_follow_up.defaultTitle', { reference: this.letter.reference }));
  protected readonly item = signal<LetterItemPick | null>(this.letter.workItem && !this.itemFinished ? this.letter.workItem : null);
  protected readonly unpicked = signal(false);
  protected readonly typeId = signal<string | null>(null);
  protected readonly priority = signal('medium');
  protected readonly dueDate = signal('');
  protected readonly assignee = signal<PersonOption[]>([]);
  protected readonly loads = candidateLoads(computed(() => { const i = this.item(); return i ? { workItemId: i.id } : {}; }));

  constructor() {
    super();
    void this.tasks.ensureMeta().then((m) => {
      if (!this.typeId()) this.typeId.set((m.types.find((t) => t.isActive && t.code === 'followup') ?? m.types.find((t) => t.isActive))?.id ?? null);
    }).catch(() => undefined);
  }
  protected pick(i: LetterItemPick | null): void { this.item.set(i); this.confirmAdd.set(false); }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    const item = this.item();
    void this.save((c) => this.api.followUp(this.letter.id, {
      title: this.title().trim(), description: null, workItemId: item?.id ?? null, typeId: this.typeId(),
      assigneeId: this.assignee()[0]?.user.id ?? null, dueDate: this.dueDate() || null, priority: this.priority(), complexity: null, requiresReview: false,
      confirmAddToWorkItem: c,
    }));
  }
}
