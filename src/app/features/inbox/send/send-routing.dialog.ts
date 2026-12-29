import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { PRIORITIES, Priority } from '../../../core/notifications/notifications.models';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { PersonPickerComponent, PickedState } from '../../../shared/person-picker/person-picker.component';
import { InboxApi } from '../data/inbox.api';
import { InboxMeta, PersonOption, PurposeMeta, RoutingPreview, RoutingPurpose, SendRoutingResponse, SendTarget } from '../data/inbox.models';
import { PURPOSE_ICON } from '../shared/routing-chips';

export const INSTRUCTIONS_MAX = 2000;

/** Client checks before sending (the server checks again): what is missing, as translation keys. */
export function sendProblems(p: PurposeMeta | null, recipients: number, max: number, instructions: string, refused: number, needsAdd: boolean, addOk: boolean): string[] {
  const out: string[] = [];
  if (!p) return ['inbox.send.pickPurpose'];
  if (recipients === 0) out.push('inbox.send.pickRecipient');
  if (recipients > (p.singleRecipient ? 1 : max)) out.push('inbox.send.tooMany');
  const text = instructions.trim();
  if (p.needsInstructions && text.length < 3) out.push('inbox.send.instructionsRequired');
  if (text.length > INSTRUCTIONS_MAX) out.push('inbox.send.instructionsTooLong');
  if (refused > 0) out.push('inbox.send.removeRefused');
  if (needsAdd && !addOk) out.push('inbox.send.confirmAdd');
  return out;
}

/**
 * Send, forward, transfer or delegate a record (06-frontend §3 "forward panel", built as a dialog so it opens over a
 * record shown in the side panel). Purpose first, then people with their access state from POST /routings/preview.
 */
@Component({
  selector: 'lawms-send-routing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe,
    IconComponent, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ title() | t }}</h2>
    <mat-dialog-content class="body">
      <p class="subject"><span class="ltr ref">{{ target.reference }}</span>@if (target.title) { · {{ target.title }} }
        @if (target.forwardOf) { <span class="muted">· {{ 'inbox.send.forwardOf' | t: { ref: target.forwardOf.reference } }}</span> }</p>

      @if (!target.fixedPurpose) {
        <span class="lbl" id="rt-purpose-lbl">{{ 'inbox.fields.purpose' | t }}</span>
        <div class="purposes" role="radiogroup" aria-labelledby="rt-purpose-lbl">
          @for (p of purposes(); track p.key) {
            <button type="button" role="radio" class="pcard" [class.on]="purpose() === p.key" [attr.aria-checked]="purpose() === p.key" (click)="setPurpose(p.key)" [attr.data-testid]="'purpose-' + p.key">
              <lawms-icon [name]="icon[p.key]" [size]="18" /><strong>{{ 'inbox.purpose.' + p.key | t }}</strong><small>{{ 'inbox.purposeHint.' + p.key | t }}</small>
            </button>
          }
        </div>
      }

      @if (rule(); as r) {
        <lawms-wi-person-picker [(selected)]="people" [max]="r.singleRecipient ? 1 : maxRecipients()" permission="inbox.read"
          [label]="r.singleRecipient ? 'inbox.fields.recipient' : 'inbox.fields.recipients'" [states]="states()" testId="rt-recipients" />
        @if (preview()?.refused?.length) {
          <ul class="refused" data-testid="rt-refused">
            @for (x of preview()!.refused; track x.userId) { <li>{{ refusedName(x.userId) }}: {{ refusalText(x.reason) | t }}</li> }
          </ul>
        }
        @if (needsAdd()) {
          <mat-checkbox [checked]="addAsMembers()" (change)="addAsMembers.set($event.checked)" data-testid="rt-add-members">{{ (isDocument ? 'inbox.send.addAsReaders' : 'inbox.send.addAsMembers') | t: { names: addedNames() } }}</mat-checkbox>
        }

        <mat-form-field appearance="outline">
          <mat-label>{{ 'inbox.fields.instructions' | t }}@if (!r.needsInstructions) { ({{ 'common.optional' | t }})}</mat-label>
          <textarea matInput rows="4" [ngModel]="instructions()" (ngModelChange)="instructions.set($event)" [attr.maxlength]="max" data-testid="rt-instructions"></textarea>
          <mat-hint align="end">{{ instructions().length }} / {{ max }}</mat-hint>
        </mat-form-field>

        <div class="row">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'inbox.fields.priority' | t }}</mat-label>
            <mat-select [value]="priority()" (selectionChange)="priority.set($event.value)" data-testid="rt-priority">
              @for (p of PRIORITIES; track p) { <mat-option [value]="p">{{ 'workItems.priority.' + p | t }}</mat-option> }
            </mat-select>
          </mat-form-field>
          @if (r.allowsDue) {
            <label class="date"><span>{{ 'inbox.fields.dueDate' | t }} ({{ 'common.optional' | t }})</span>
              <input type="date" [min]="today" [value]="dueDate() ?? ''" (change)="dueDate.set($any($event.target).value || null)" data-testid="rt-due" /></label>
          }
        </div>
        @if (!r.ackFixed) {
          <mat-checkbox [checked]="requiresAck()" (change)="requiresAck.set($event.checked)" data-testid="rt-ack">{{ 'inbox.send.requiresAck' | t }}</mat-checkbox>
        }
        @for (w of warnings(); track w) { <div class="lawms-alert warn" role="status">{{ w }}</div> }
      }
      @if (error()) { <div class="lawms-alert error" role="alert" data-testid="rt-error">{{ error() }}</div> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (problems().length && touched()) { <span class="why">{{ problems()[0] | t }}</span> }
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy()" (click)="submit()" data-testid="rt-send"><lawms-icon name="send" [size]="16" class="gap" />{{ 'inbox.send.send' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .body { display: flex; flex-direction: column; gap: 12px; min-width: min(560px, 86vw); }
    .subject { margin: 0; font-weight: 600; }
    .ref { color: var(--lawms-muted); font-weight: 400; }
    .muted { color: var(--lawms-muted); font-weight: 400; }
    .lbl { font-size: 13px; color: var(--lawms-muted); }
    .purposes { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; }
    .pcard { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--lawms-line); border-radius: 14px; color: var(--lawms-navy); }
    .pcard small { color: var(--lawms-muted); font-size: 12px; line-height: 1.4; }
    .pcard.on { border-color: var(--lawms-navy); background: var(--lawms-tint); box-shadow: inset 0 0 0 1px var(--lawms-navy); }
    .pcard:focus-visible { outline: 3px solid var(--lawms-sky); }
    .refused { margin: 0; padding-inline-start: 18px; color: var(--lawms-red-text); font-size: 13px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
    .date { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--lawms-muted); }
    .date input { height: 52px; border: 1px solid #c9d3e3; border-radius: 10px; padding: 0 10px; font: inherit; color: var(--lawms-ink); }
    mat-form-field { width: 100%; }
    .why { color: var(--lawms-red-text); font-size: 13px; margin-inline-end: auto; }
    .gap { margin-inline-end: 6px; }
    @media (max-width: 700px) { .row { grid-template-columns: 1fr; } .body { min-width: 0; } }
  `,
})
export class SendRoutingDialogComponent {
  protected readonly target = inject<SendTarget>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<SendRoutingDialogComponent, SendRoutingResponse | undefined>);
  private readonly api = inject(InboxApi);
  private readonly language = inject(LanguageService);
  /** A document gets a reader, never a member of its record (11 03-design §10). */
  protected readonly isDocument = this.target.kind === 'document';
  protected readonly PRIORITIES = PRIORITIES;
  protected readonly icon = PURPOSE_ICON;
  protected readonly max = INSTRUCTIONS_MAX;
  protected readonly today = new Date().toISOString().slice(0, 10);

  protected readonly meta = signal<InboxMeta | null>(null);
  protected readonly purpose = signal<RoutingPurpose | null>(this.target.fixedPurpose ?? this.target.resendOf?.purpose ?? null);
  protected readonly people = signal<PersonOption[]>([]);
  protected readonly instructions = signal(this.target.resendOf?.instructions ?? '');
  protected readonly priority = signal<Priority>('medium');
  protected readonly dueDate = signal<string | null>(null);
  protected readonly requiresAck = signal(false);
  protected readonly addAsMembers = signal(false);
  protected readonly preview = signal<RoutingPreview | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly touched = signal(false);

  protected readonly purposes = computed(() => (this.meta()?.purposes ?? []).filter((p) => this.target.purposes.includes(p.key)));
  protected readonly rule = computed(() => this.meta()?.purposes.find((p) => p.key === this.purpose()) ?? null);
  protected readonly maxRecipients = computed(() => this.meta()?.maxRecipients ?? 20);
  /** Who gets access to the record by this send. */
  protected readonly addedNames = computed(() => (this.preview()?.willBeAdded ?? []).map((u) => this.language.pick(u.fullNameAr, u.fullNameEn)).join('، '));
  protected readonly needsAdd = computed(() => (this.preview()?.willBeAdded.length ?? 0) > 0);
  protected readonly states = computed<Record<string, PickedState>>(() => {
    const p = this.preview();
    const out: Record<string, PickedState> = {};
    if (!p) return out;
    for (const u of p.ok) out[u.id] = { state: 'ok', label: this.language.t('inbox.access.ok') };
    for (const u of p.willBeAdded) out[u.id] = { state: 'will_be_added', label: this.language.t(this.isDocument ? 'inbox.access.document_will_be_added' : 'inbox.access.will_be_added') };
    for (const r of p.refused) out[r.userId] = { state: 'refused', label: this.language.t('inbox.access.refused') };
    return out;
  });
  protected readonly warnings = computed(() => (this.preview()?.warnings ?? []).map((w) => this.warningText(w)));
  protected readonly problems = computed(() => sendProblems(this.rule(), this.people().length, this.maxRecipients(), this.instructions(),
    this.preview()?.refused.length ?? 0, this.needsAdd(), this.addAsMembers()));
  protected readonly title = computed(() => this.target.forwardOf ? 'inbox.send.forwardTitle'
    : this.target.resendOf ? 'inbox.send.resendTitle'
    : this.target.fixedPurpose ? `inbox.send.title_${this.target.fixedPurpose}` : this.isDocument ? 'inbox.send.titleDocument' : 'inbox.send.title');

  private previewId = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    firstValueFrom(this.api.meta()).then((m) => {
      this.meta.set(m);
      if (!this.purpose() && this.target.purposes.length === 1) this.setPurpose(this.target.purposes[0]);
      else this.applyRule();
    }).catch((e) => this.error.set(errorMessage(this.language, e)));
    if (this.target.resendOf?.recipient) {
      const u = this.target.resendOf.recipient;
      this.people.set([{ user: u, jobTitleAr: null, jobTitleEn: null, isAvailable: true }]);
    }
    effect(() => {
      const ids = this.people().map((p) => p.user.id);
      const purpose = this.purpose();
      untracked(() => this.schedulePreview(purpose, ids));
    });
  }

  protected setPurpose(p: RoutingPurpose): void {
    this.purpose.set(p);
    this.applyRule();
    const r = this.rule();
    if (r?.singleRecipient && this.people().length > 1) this.people.set(this.people().slice(0, 1));
  }

  private applyRule(): void {
    const r = this.rule();
    if (!r) return;
    this.requiresAck.set(r.ackDefault);
    // V1: no deadline unless the admin turned a prefill on.
    this.dueDate.set(r.allowsDue ? (this.meta()?.prefilledDueDate ?? null) : null);
  }

  protected refusedName(id: string): string {
    const p = this.people().find((x) => x.user.id === id);
    return p ? this.language.pick(p.user.fullNameAr, p.user.fullNameEn) : '';
  }

  protected refusalText(reason: string): string { return this.isDocument && (reason === 'cannot_add' || reason === 'no_record_access') ? 'inbox.refusal.cannot_open_document' : `inbox.refusal.${reason}`; }

  private warningText(w: string): string {
    if (w.startsWith('recipient_not_available:')) {
      const [, id, until] = w.split(':');
      const name = this.refusedName(id);
      return until ? this.language.t('inbox.warnings.awayUntil', { name, date: formatDate(`${until}T00:00:00`, this.language.lang()) })
        : this.language.t('inbox.warnings.away', { name });
    }
    return this.language.has(`inbox.warnings.${w}`) ? this.language.t(`inbox.warnings.${w}`) : w;
  }

  private schedulePreview(purpose: RoutingPurpose | null, ids: string[]): void {
    if (this.timer) clearTimeout(this.timer);
    const id = ++this.previewId;
    if (!purpose || !ids.length) { this.preview.set(null); return; }
    this.timer = setTimeout(async () => {
      try {
        const p = await firstValueFrom(this.api.preview(this.target.kind, this.target.id, purpose, ids));
        if (id === this.previewId) this.preview.set(p);
      } catch { if (id === this.previewId) this.preview.set(null); }
    }, 200);
  }

  protected async submit(): Promise<void> {
    this.touched.set(true);
    if (this.problems().length) { this.error.set(''); return; }
    const purpose = this.purpose()!;
    const body = {
      purpose, recipientIds: this.people().map((p) => p.user.id), instructions: this.instructions().trim() || null, priority: this.priority(),
      dueDate: this.rule()?.allowsDue ? this.dueDate() : null, requiresAck: this.rule()?.ackFixed ? null : this.requiresAck(), addAsMembers: this.addAsMembers(),
    };
    this.busy.set(true);
    this.error.set('');
    try {
      const r = this.target.forwardOf
        ? await firstValueFrom(this.api.forward(this.target.forwardOf.id, body))
        : await firstValueFrom(this.api.send({ ...body, subjectKind: this.target.kind, subjectId: this.target.id, resendOf: this.target.resendOf?.id ?? null }));
      this.ref.close(r);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
      if (e instanceof ApiError && e.code === 'Routing.RecipientNoAccess') this.schedulePreview(purpose, body.recipientIds);
    } finally {
      this.busy.set(false);
    }
  }
}

/** Opens the send dialog; resolves with the server's answer, or undefined when closed. */
export function openSendRouting(dialog: MatDialog, target: SendTarget): Promise<SendRoutingResponse | undefined> {
  return firstValueFrom(dialog.open<SendRoutingDialogComponent, SendTarget, SendRoutingResponse | undefined>(SendRoutingDialogComponent, {
    data: target, width: '680px', maxWidth: '96vw', autoFocus: false,
  }).afterClosed());
}
