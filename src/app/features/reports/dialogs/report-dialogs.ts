import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { candidateLoads } from '../../kpis/data/candidate-loads';
import { KpiHistoryChoice } from '../../kpis/data/kpi.models';
import { KpiHistoryChoiceComponent } from '../../kpis/shared/kpi-history-choice.component';
import { PRIORITIES } from '../../tasks/data/task.models';
import { TasksStore } from '../../tasks/data/tasks.store';
import { PersonOption } from '../../work-items/data/work-item.models';
import { REPORT_LEVELS, Recommendation, ReportDetail, ReportLevel, ReportVersionResponse, SubmitOptions } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';

const COMMON = [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatRadioModule, TranslatePipe];
const STYLES = `
  mat-form-field, .full { width: 100%; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .col { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; }
  .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0; line-height: 1.7; }
  .check { display: inline-flex; align-items: flex-start; gap: 8px; font-size: 14.5px; line-height: 1.6; }
  .check input { margin-top: 5px; }
  .danger { --mat-button-filled-container-color: var(--lawms-red-text); }
  .stage { border: 1px solid var(--lawms-line); border-radius: 14px; padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; }
  .stage h3 { margin: 0; font-size: 14.5px; display: flex; gap: 8px; align-items: center; }
  .stage .num { width: 24px; height: 24px; border-radius: 50%; background: var(--lawms-navy); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 12.5px; }
  .warn { padding: 10px 12px; border-radius: 12px; background: #fff8ef; border: 1px solid #f6d8b5; color: var(--lawms-orange-text); font-size: 13.5px; line-height: 1.7; }
  .warn ul { margin: 4px 0 0; padding-inline-start: 18px; }
  .bad { background: #fdecec; border-color: #f3c3c3; color: var(--lawms-red-text); }
  .choice { display: flex; gap: 8px; flex-wrap: wrap; }
  .choice button { all: unset; cursor: pointer; padding: 10px 16px; border-radius: 12px; border: 1px solid #c9d3e3; font-size: 14.5px; display: inline-flex; gap: 6px; align-items: center; }
  .choice button.on { border-color: var(--lawms-navy); background: #eef4fc; color: var(--lawms-navy); font-weight: 600; }
  .choice button.on.ret { border-color: var(--lawms-orange); background: #fff3e8; color: var(--lawms-orange-text); }
  .choice button:focus-visible { outline: 3px solid var(--lawms-sky); }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
`;

/** "Report.PersonNotOnItem" with canAdd: the next save confirms adding the people to the work item (T4). */
export function reportNotOnItem(e: unknown): { canAdd: boolean } | null {
  return e instanceof ApiError && e.code === 'Report.PersonNotOnItem' ? { canAdd: e.extras['canAdd'] === true } : null;
}

/** Shared busy / error / confirm-to-add handling of the report dialogs. */
abstract class ReportDialogBase {
  protected readonly language = inject(LanguageService);
  protected readonly api = inject(ReportsApi);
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
      const t4 = reportNotOnItem(e);
      if (t4?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
  protected person(p: PersonOption): string { return this.language.pick(p.user.fullNameAr, p.user.fullNameEn); }
}

/** Submit for approval (row 6 A): one person per role step, fixed people shown, empty required sections and the attachments reminder. */
@Component({
  selector: 'lawms-report-submit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'reports.submit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      @if (options(); as o) {
        @if (o.approvedByDefault) {
          <p class="hint" data-testid="by-default">{{ 'reports.submit.byDefault' | t }}</p>
          <label class="check"><input type="checkbox" [ngModel]="askAnyway()" (ngModelChange)="askAnyway.set($event)" data-testid="ask-anyway" />{{ 'reports.submit.askAnyway' | t }}</label>
        }
        @if (asks()) { <p class="hint">{{ 'reports.submit.body' | t }}</p> }
        @for (s of asks() ? o.steps : []; track s.position) {
          <div class="stage" data-testid="submit-step">
            <h3><span class="num">{{ s.position }}</span>{{ language.pick(s.nameAr, s.nameEn) }}</h3>
            @if (s.fixedUser; as u) {
              <span>{{ language.pick(u.fullNameAr, u.fullNameEn) }}</span>
              @if (s.fixedUserInvalid) { <div class="warn bad">{{ 'reports.submit.fixedInvalid' | t }}</div> }
            } @else {
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'reports.submit.pick' | t: { role: s.role ? language.pick(s.role.nameAr, s.role.nameEn) : '' } }}</mat-label>
                <mat-select [ngModel]="picked()[s.position]" (ngModelChange)="pick(s.position, $event)" [attr.data-testid]="'submit-approver-' + s.position">
                  @for (c of s.candidates; track c.user.id) { <mat-option [value]="c.user.id">{{ person(c) }}@if (!c.isAvailable) { · {{ 'reports.submit.away' | t }} }</mat-option> }
                </mat-select>
              </mat-form-field>
              @if (!s.candidates.length) { <div class="warn bad">{{ 'reports.submit.noCandidates' | t }}</div> }
            }
          </div>
        }
        @if (o.emptyRequiredSections.length) {
          <div class="warn bad" role="alert" data-testid="submit-empty">{{ 'reports.submit.emptySections' | t }}<ul>@for (s of o.emptyRequiredSections; track s) { <li>{{ s }}</li> }</ul></div>
        }
        @if (o.requiredAttachments.length) {
          <div class="warn" data-testid="submit-attachments">{{ 'reports.submit.attachments' | t: { n: o.attachmentsCount } }}<ul>@for (a of o.requiredAttachments; track a) { <li>{{ a }}</li> }</ul></div>
        }
        @if (confirmAdd()) { <div class="warn">{{ 'reports.t4.confirm' | t }}</div> }
      } @else if (!error()) { <p class="hint">{{ 'common.loading' | t }}</p> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !ready()" (click)="ok()" data-testid="submit-confirm">{{ (confirmAdd() ? 'reports.t4.addAndSave' : 'reports.actions.submit') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportSubmitDialogComponent extends ReportDialogBase {
  protected readonly report = inject<ReportDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReportSubmitDialogComponent>);
  protected readonly options = signal<SubmitOptions | null>(null);
  protected readonly picked = signal<Record<number, string>>({});
  /** The department manager's own reports skip the steps, unless they ask for approval anyway. */
  protected readonly askAnyway = signal(false);
  protected readonly asks = computed(() => !this.options()?.approvedByDefault || this.askAnyway());
  protected readonly ready = computed(() => {
    const o = this.options();
    if (!o || o.emptyRequiredSections.length) return false;
    return !this.asks() || o.steps.every((s) => (s.fixedUser ? !s.fixedUserInvalid : !!this.picked()[s.position]));
  });

  constructor() {
    super();
    firstValueFrom(this.api.submitOptions(this.report.id)).then((o) => {
      const p: Record<number, string> = {};
      for (const s of o.steps) if (!s.fixedUser && s.lastApproverId && s.candidates.some((c) => c.user.id === s.lastApproverId)) p[s.position] = s.lastApproverId;
      this.picked.set(p);
      this.options.set(o);
    }).catch((e) => this.error.set(errorMessage(this.language, e)));
  }
  protected pick(position: number, id: string): void { this.picked.update((p) => ({ ...p, [position]: id })); }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void { void this.save((c) => this.api.submit(this.report.id, this.asks() ? this.picked() : {}, this.report.version, c, this.askAnyway())); }
}

export interface DecideData { report: ReportDetail; decision?: 'approve' | 'return'; }

/** Approve, or return with a note (row 6 A). Phones open the same form as a bottom sheet (row 10 C). */
@Component({
  selector: 'lawms-report-decide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, IconComponent],
  template: `
    <h2 mat-dialog-title class="t">{{ 'reports.decide.title' | t }}</h2>
    <div class="body col">
      <p class="hint">{{ 'reports.decide.body' | t: { reference: data.report.reference, step: step() } }}</p>
      <div class="choice" role="radiogroup" [attr.aria-label]="'reports.decide.title' | t">
        <button type="button" role="radio" [class.on]="decision() === 'approve'" [attr.aria-checked]="decision() === 'approve'" (click)="decision.set('approve')" data-testid="decide-approve"><lawms-icon name="check" [size]="16" />{{ 'reports.actions.approve' | t }}</button>
        <button type="button" role="radio" class="ret" [class.on]="decision() === 'return'" [attr.aria-checked]="decision() === 'return'" (click)="decision.set('return')" data-testid="decide-return"><lawms-icon name="undo" [size]="16" />{{ 'reports.actions.return' | t }}</button>
      </div>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'reports.decide.note' | t }}@if (decision() !== 'return') { ({{ 'common.optional' | t }})}</mat-label>
        <textarea matInput rows="3" maxlength="2000" [ngModel]="note()" (ngModelChange)="note.set($event)" data-testid="decide-note"></textarea>
        @if (decision() === 'return') { <mat-hint>{{ 'reports.decide.noteHint' | t }}</mat-hint> }
      </mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <div class="row">
        <button mat-button type="button" (click)="close(false)">{{ 'common.cancel' | t }}</button>
        <button mat-flat-button type="button" [disabled]="busy() || !decision() || (decision() === 'return' && note().trim().length < 3)" (click)="ok()" data-testid="decide-confirm">{{ 'reports.decide.send' | t }}</button>
      </div>
    </div>`,
  styles: STYLES + `
    :host { display: block; } .t { margin: 0; padding: 20px 24px 0; } .body { padding: 12px 24px 20px; }
    .row { display: flex; justify-content: flex-end; gap: 8px; }
  `,
})
export class ReportDecideComponent extends ReportDialogBase {
  private readonly dialogRef = inject(MatDialogRef<ReportDecideComponent>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<ReportDecideComponent>, { optional: true });
  protected readonly data: DecideData = inject<DecideData>(MAT_DIALOG_DATA, { optional: true }) ?? inject<DecideData>(MAT_BOTTOM_SHEET_DATA);
  protected readonly decision = signal<'approve' | 'return' | null>(this.data.decision ?? null);
  protected readonly note = signal('');
  protected step(): string {
    const s = this.data.report.currentStep;
    return s ? this.language.pick(s.nameAr, s.nameEn) : '';
  }
  close(r: unknown): void { if (this.dialogRef) this.dialogRef.close(r); else this.sheetRef?.dismiss(r); }
  protected ok(): void {
    const d = this.decision();
    if (d) void this.save(() => this.api.decide(this.data.report.id, d, this.note().trim() || null, this.data.report.version));
  }
}

export type PersonMode = 'approver' | 'author' | 'people' | 'distribute';

/** Change the approver of the open step, the author, the contributors / readers, or send for information. */
@Component({
  selector: 'lawms-report-person-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.' + data.mode + '.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'reports.dialog.' + data.mode + '.body' | t }}</p>
      @switch (data.mode) {
        @case ('people') {
          <lawms-wi-person-picker label="reports.fields.contributors" permission="reports.read" [(selected)]="contributors" [max]="20" testId="report-contributors" />
          <lawms-wi-person-picker label="reports.fields.readers" [permission]="recipientPermission" [(selected)]="readers" [max]="50" testId="report-readers" />
        }
        @case ('distribute') {
          <lawms-wi-person-picker label="reports.fields.recipients" [permission]="recipientPermission" [(selected)]="picked" [max]="20" testId="report-recipients" />
          <mat-form-field appearance="outline"><mat-label>{{ 'reports.fields.message' | t }} ({{ 'common.optional' | t }})</mat-label>
            <textarea matInput rows="2" maxlength="1000" [ngModel]="text()" (ngModelChange)="text.set($event)"></textarea></mat-form-field>
        }
        @default {
          <lawms-wi-person-picker [max]="1" [label]="data.mode === 'author' ? 'reports.fields.author' : 'reports.fields.approver'" permission="reports.read" [(selected)]="picked" testId="report-person" />
          @if (data.mode === 'author') {
            <mat-form-field appearance="outline"><mat-label>{{ 'workItems.fields.reason' | t }} ({{ 'common.optional' | t }})</mat-label>
              <textarea matInput rows="2" maxlength="1000" [ngModel]="text()" (ngModelChange)="text.set($event)"></textarea></mat-form-field>
          }
        }
      }
      @if (confirmAdd()) { <div class="warn">{{ 'reports.t4.confirm' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || (data.mode !== 'people' && !picked().length)" (click)="ok()" data-testid="person-confirm">{{ (confirmAdd() ? 'reports.t4.addAndSave' : 'reports.dialog.' + data.mode + '.confirm') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportPersonDialogComponent extends ReportDialogBase {
  protected readonly data = inject<{ report: ReportDetail; mode: PersonMode }>(MAT_DIALOG_DATA);
  /** Being sent a restricted report is enough to read it; an internal one needs the permission. */
  protected readonly recipientPermission = this.data.report.effectiveLevel === 'internal' ? 'reports.read' : null;
  private readonly ref = inject(MatDialogRef<ReportPersonDialogComponent>);
  protected readonly picked = signal<PersonOption[]>([]);
  protected readonly contributors = signal<PersonOption[]>(this.data.report.contributors.map((u) => ({ user: u, jobTitleEn: null, jobTitleAr: null, isAvailable: true })));
  protected readonly readers = signal<PersonOption[]>(this.data.report.readers.map((u) => ({ user: u, jobTitleEn: null, jobTitleAr: null, isAvailable: true })));
  protected readonly text = signal('');
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    const r = this.data.report;
    const id = this.picked()[0]?.user.id;
    switch (this.data.mode) {
      case 'approver': if (id) void this.save((c) => this.api.changeApprover(r.id, id, r.version, c)); return;
      case 'author': if (id) void this.save((c) => this.api.author(r.id, id, this.text().trim() || null, r.version, c)); return;
      case 'people': void this.save((c) => this.api.people(r.id, this.contributors().map((p) => p.user.id), this.readers().map((p) => p.user.id), r.version, c)); return;
      case 'distribute': void this.save(() => this.api.distribute(r.id, this.picked().map((p) => p.user.id), this.text().trim() || null)); return;
    }
  }
}

/** Edit the header: title, addressed to, type, due date. */
@Component({
  selector: 'lawms-report-edit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.edit.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.title' | t }}</mat-label>
        <input matInput required maxlength="300" [(ngModel)]="title" data-testid="edit-title" /></mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.addressedTo' | t }} ({{ 'common.optional' | t }})</mat-label>
        <input matInput maxlength="200" [(ngModel)]="addressedTo" /></mat-form-field>
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.type' | t }}</mat-label>
          <mat-select [(ngModel)]="typeId">@for (c of store.meta()?.types ?? []; track c.id) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.dueDate' | t }} ({{ 'common.optional' | t }})</mat-label>
          <input matInput type="date" [(ngModel)]="dueDate" /></mat-form-field>
      </div>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || title.trim().length < 3" (click)="ok()" data-testid="edit-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportEditDialogComponent extends ReportDialogBase {
  protected readonly report = inject<ReportDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReportEditDialogComponent>);
  protected readonly store = inject(ReportsStore);
  protected title = this.report.title;
  protected addressedTo = this.report.addressedTo ?? '';
  protected typeId = this.report.type.id;
  protected dueDate = this.report.dueDate ?? '';
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save(() => this.api.update(this.report.id, {
      title: this.title.trim(), addressedTo: this.addressedTo.trim() || null, reportTypeId: this.typeId, dueDate: this.dueDate || null, version: this.report.version,
    }));
  }
}

/** Make the report restricted: name who can read it, or confirm "only me" (feature 11, 09 RR1). */
@Component({
  selector: 'lawms-report-level-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.level.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'reports.dialog.level.body' | t }}</p>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.level' | t }}</mat-label>
        <mat-select [(ngModel)]="level">@for (l of levels; track l) { <mat-option [value]="l">{{ 'workItems.level.' + l | t }}</mat-option> }</mat-select></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'workItems.fields.reason' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason"></textarea></mat-form-field>
      <lawms-wi-person-picker label="reports.fields.readers" [permission]="null" [(selected)]="readers" [exclude]="onReport" [max]="50" testId="level-readers" />
      @if (alone()) { <label class="check"><input type="checkbox" [ngModel]="onlyMe()" (ngModelChange)="onlyMe.set($event)" data-testid="level-only-me" />{{ 'workItems.create.onlyMe' | t }}</label> }
      @if (confirmAdd()) { <div class="warn">{{ 'reports.t4.confirm' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || level === report.level || (alone() && !onlyMe())" (click)="ok()" data-testid="level-save">{{ (confirmAdd() ? 'reports.t4.addAndSave' : 'common.save') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportLevelDialogComponent extends ReportDialogBase {
  protected readonly report = inject<ReportDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReportLevelDialogComponent>);
  protected readonly levels = REPORT_LEVELS.filter((l) => REPORT_LEVELS.indexOf(l) > REPORT_LEVELS.indexOf(this.report.level));
  protected level: ReportLevel = this.levels[0] ?? this.report.level;
  protected reason = '';
  protected readonly readers = signal<PersonOption[]>([]);
  protected readonly onlyMe = signal(false);
  protected readonly onReport = [this.report.author, ...this.report.contributors, ...this.report.readers].flatMap((u) => (u ? [u.id] : []));
  /** Nobody else is named. Someone on the report's restricted work item counts too, but only the server knows them. */
  protected readonly alone = computed(() => !this.readers().length && !this.report.contributors.length && !this.report.readers.length
    && this.report.author?.id === this.me);
  private readonly me = inject(AuthStore).user()?.id;
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save((c) => this.api.level(this.report.id, this.level, this.reason.trim() || null, this.report.version, this.readers().map((p) => p.user.id), this.onlyMe(), c));
  }
}

/** Issue an approved report: date, optional people to send it to for information, and a message. */
@Component({
  selector: 'lawms-report-issue-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.issue.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'reports.dialog.issue.body' | t }}</p>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'reports.fields.issuedOn' | t }}</mat-label>
        <input matInput type="date" [(ngModel)]="issuedOn" [max]="today" data-testid="issue-date" /></mat-form-field>
      <lawms-wi-person-picker label="reports.fields.recipients" [permission]="recipientPermission" [(selected)]="recipients" [max]="20" testId="issue-recipients" />
      <mat-form-field appearance="outline"><mat-label>{{ 'reports.fields.message' | t }} ({{ 'common.optional' | t }})</mat-label>
        <textarea matInput rows="2" maxlength="1000" [(ngModel)]="message"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy()" (click)="ok()" data-testid="issue-confirm">{{ 'reports.actions.issue' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportIssueDialogComponent extends ReportDialogBase {
  protected readonly report = inject<ReportDetail>(MAT_DIALOG_DATA);
  protected readonly recipientPermission = this.report.effectiveLevel === 'internal' ? 'reports.read' : null;
  private readonly ref = inject(MatDialogRef<ReportIssueDialogComponent>);
  protected readonly today = inject(ReportsStore).meta()?.today ?? new Date().toISOString().slice(0, 10);
  protected issuedOn = this.today;
  protected readonly recipients = signal<PersonOption[]>([]);
  protected message = '';
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save(() => this.api.issue(this.report.id, this.issuedOn || null, this.recipients().map((p) => p.user.id), this.message.trim() || null, this.report.version));
  }
}

/** A follow-up task for one recommendation (RP12: on the report's work item, or standalone when it has none). */
@Component({
  selector: 'lawms-report-follow-up-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.followUp.title' | t: { n: data.recommendation.number ?? '' } }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ data.recommendation.text }}</p>
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.title' | t }}</mat-label>
        <input matInput required maxlength="300" [(ngModel)]="title" data-testid="followup-title" /></mat-form-field>
      <div class="grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.type' | t }}</mat-label>
          <mat-select [(ngModel)]="typeId" data-testid="followup-type">@for (c of tasks.meta()?.types ?? []; track c.id) { @if (c.isActive) { <mat-option [value]="c.id">{{ language.pick(c.nameAr, c.nameEn) }}</mat-option> } }</mat-select></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.priority' | t }}</mat-label>
          <mat-select [(ngModel)]="priority">@for (p of PRIORITIES; track p) { <mat-option [value]="p">{{ 'workItems.priority.' + p | t }}</mat-option> }</mat-select></mat-form-field>
      </div>
      <lawms-wi-person-picker [max]="1" label="tasks.fields.assignee" permission="tasks.read" [(selected)]="assignee" [loads]="loads()" testId="followup-assignee" />
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'tasks.fields.dueDate' | t }} ({{ 'common.optional' | t }})</mat-label>
        <input matInput type="date" [(ngModel)]="dueDate" /></mat-form-field>
      @if (confirmAdd()) { <div class="warn">{{ 'reports.t4.confirm' | t }}</div> }
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || title.trim().length < 3 || !typeId" (click)="ok()" data-testid="followup-create">{{ (confirmAdd() ? 'reports.t4.addAndSave' : 'reports.dialog.followUp.confirm') | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportFollowUpDialogComponent extends ReportDialogBase {
  protected readonly data = inject<{ report: ReportDetail; recommendation: Recommendation }>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReportFollowUpDialogComponent>);
  protected readonly tasks = inject(TasksStore);
  protected readonly PRIORITIES = PRIORITIES;
  protected title = this.data.recommendation.text.slice(0, 300);
  protected typeId = '';
  protected priority = 'medium';
  protected dueDate = '';
  protected readonly assignee = signal<PersonOption[]>([]);
  protected readonly loads = candidateLoads(computed(() => (this.data.report.workItem ? { workItemId: this.data.report.workItem.id } : {})));
  constructor() {
    super();
    void this.tasks.ensureMeta().then((m) => { if (!this.typeId) this.typeId = m.types.find((t) => t.isActive)?.id ?? ''; }).catch(() => undefined);
  }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void {
    void this.save((c) => this.api.followUp(this.data.report.id, this.data.recommendation.id, {
      title: this.title.trim(), description: this.data.recommendation.text, workItemId: null, typeId: this.typeId || null,
      assigneeId: this.assignee()[0]?.user.id ?? null, dueDate: this.dueDate || null, priority: this.priority, complexity: null, requiresReview: false,
      confirmAddToWorkItem: c,
    }));
  }
}

/** Delete an archived report for good: what goes with it, KPI history choice, reason, its reference and the caller's password. */
@Component({
  selector: 'lawms-report-delete-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...COMMON, KpiHistoryChoiceComponent],
  template: `
    <h2 mat-dialog-title>{{ 'reports.dialog.delete.title' | t }}</h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'reports.dialog.delete.body' | t }}</p>
      @if (preview(); as p) { <p class="hint" data-testid="delete-preview">{{ 'reports.dialog.delete.counts' | t: { versions: p.versions, files: p.attachments, comments: p.comments, followUps: p.followUps } }}</p>
        @if (p.documents) { <p class="hint" data-testid="delete-documents">{{ 'documents.goWith' | t: { n: p.documents } }}</p> } }
      <lawms-kpi-history-choice [(choice)]="kpiHistory" />
      <mat-form-field appearance="outline"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label><textarea matInput rows="2" maxlength="1000" [(ngModel)]="reason"></textarea></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'reports.dialog.delete.typeReference' | t: { reference: report.reference } }}</mat-label><input matInput [(ngModel)]="confirm" autocomplete="off" /></mat-form-field>
      <mat-form-field appearance="outline"><mat-label>{{ 'tasks.dialog.delete.password' | t }}</mat-label><input matInput type="password" [(ngModel)]="password" autocomplete="current-password" /></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="danger" type="button" [disabled]="busy() || reason.trim().length < 3 || confirm !== report.reference || !password" (click)="ok()">{{ 'reports.actions.delete' | t }}</button>
    </mat-dialog-actions>`,
  styles: STYLES,
})
export class ReportDeleteDialogComponent extends ReportDialogBase {
  protected readonly report = inject<ReportDetail>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReportDeleteDialogComponent>);
  protected readonly preview = signal<{ versions: number; attachments: number; comments: number; followUps: number; documents?: number } | null>(null);
  protected readonly kpiHistory = signal<KpiHistoryChoice>('keep');
  protected reason = '';
  protected confirm = '';
  protected password = '';
  constructor() {
    super();
    firstValueFrom(this.api.deletePreview(this.report.id)).then((p) => this.preview.set(p)).catch(() => undefined);
  }
  protected close(r: unknown): void { this.ref.close(r); }
  protected ok(): void { void this.save(() => this.api.delete(this.report.id, this.reason.trim(), this.confirm, this.password, this.kpiHistory())); }
}

export type { ReportVersionResponse };
