import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { Observable, firstValueFrom, map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { isolateLtr } from '../../../core/util/format';
import { PersonPickerComponent, PickOption } from '../../../shared/person-picker/person-picker.component';
import { Confidentiality, DocumentAudience, DocumentLinkKind, DocumentPeopleOptions, PersonOption } from '../data/document.models';
import { DocumentsApi } from '../data/documents.api';
import { AudienceAnswer, WhoWillSee, whoWillSee } from './document-rules';

/** The record a document is (or will be) on, as far as this question needs it. */
export interface AudienceRecord { kind: DocumentLinkKind; id: string; reference: string; }

/**
 * "Who is it for?" (03-design §4): the people of the record or named people only, a people picker and "Only me", and under them the line that
 * says who will be able to open the document. Nothing is answered for the person. For an internal document only the line shows.
 */
@Component({
  selector: 'lawms-document-audience',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PersonPickerComponent],
  template: `
    @if (level() === 'restricted') {
      @if (canChooseRecord()) {
        <div class="opts" role="radiogroup" [attr.aria-label]="'documents.audience.title' | t">
          <span class="lbl" aria-hidden="true">{{ 'documents.audience.title' | t }}</span>
          <label class="opt"><input type="radio" [name]="name" [checked]="audience() === 'record'" (change)="audience.set('record')" data-testid="audience-record" />
            <span>{{ record() ? language.t('documents.audience.record', { reference: ltr(record()!.reference) }) : ('documents.audience.recordHidden' | t) }}@if (recordPeople() !== null) { ({{ recordPeople() }})}</span></label>
          <label class="opt"><input type="radio" [name]="name" [checked]="audience() === 'named'" (change)="audience.set('named')" data-testid="audience-named" />
            <span>{{ 'documents.audience.named' | t }}</span></label>
        </div>
      }
      @if (audience()) {
        <lawms-wi-person-picker [label]="audience() === 'record' ? 'documents.audience.alsoPeople' : 'documents.audience.people'" [selected]="people()" (selectedChange)="onPeople($event)"
          [exclude]="implicitMe() ? [me] : []" [locked]="locked()" [max]="max()" [search]="search" testId="audience-people" />
        @if (implicitMe()) { <p class="hint">{{ 'documents.audience.youToo' | t }}</p> }
        @if (askOnlyMe() && audience() === 'named' && !others()) {
          <label class="opt"><input type="checkbox" [checked]="onlyMe()" (change)="onlyMe.set($any($event.target).checked)" data-testid="audience-only-me" /><span>{{ 'documents.audience.onlyMe' | t }}</span></label>
        }
      }
    }
    @if (who(); as w) {
      <p class="who" aria-live="polite" data-testid="who-will-see"><lawms-icon [name]="level() === 'restricted' ? 'lock' : 'globe'" [size]="15" /><span>{{ 'documents.who.title' | t }} <strong>{{ text(w) }}</strong></span></p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .opts { display: flex; flex-direction: column; gap: 8px; } .lbl { font-size: 13.5px; color: var(--lawms-muted); }
    .opt { display: inline-flex; gap: 8px; align-items: center; font-size: 14.5px; line-height: 1.6; }
    .hint { margin: 0; font-size: 12.5px; color: var(--lawms-muted); }
    .who { margin: 0; display: flex; gap: 8px; align-items: baseline; padding: 10px 12px; border-radius: 12px; background: var(--lawms-tint); color: var(--lawms-navy); font-size: 14px; line-height: 1.7; }
    .who strong { font-weight: 600; }
  `,
})
export class DocumentAudienceComponent {
  private static seq = 0;
  protected readonly name = `document-audience-${++DocumentAudienceComponent.seq}`;
  readonly level = input.required<Confidentiality | null>();
  readonly record = input<AudienceRecord | null>(null);
  /** The existing document whose people are edited; not set while a new one is added. */
  readonly documentId = input<string | null>(null);
  /** The document is on a record this person can't open: "the record's people" stays possible without naming it. */
  readonly hiddenRecord = input(false);
  /** The person who is adding the document is always one of its people and is not in the list. */
  readonly implicitMe = input(false);
  readonly askOnlyMe = input(true);
  readonly showWho = input(true);
  readonly locked = input<string[]>([]);
  readonly max = input(50);
  readonly audience = model<DocumentAudience | null>(null);
  readonly people = model<PersonOption[]>([]);
  readonly onlyMe = model(false);

  private readonly api = inject(DocumentsApi);
  protected readonly language = inject(LanguageService);
  protected readonly me = inject(AuthStore).user()?.id ?? '';
  /** How many active people are on the record; null while unknown. A task without a work item has none of its own. */
  protected readonly recordPeople = signal<number | null>(null);
  /** Known answers to "is this person on the record?". */
  private readonly onRecord = signal<ReadonlyMap<string, boolean>>(new Map());
  protected readonly canChooseRecord = computed(() => this.hiddenRecord() || (!!this.record() && this.recordPeople() !== 0));
  protected readonly others = computed(() => this.people().filter((p) => p.user.id !== this.me).length);
  protected readonly who = computed(() => !this.showWho() ? null : whoWillSee({
    level: this.level(), audience: this.level() === 'restricted' && !this.answered() ? null : this.audience(), reference: this.record()?.reference ?? null, hidden: this.hiddenRecord(),
    recordPeople: this.recordPeople(), named: this.people().length + (this.implicitMe() ? 1 : 0),
    offRecord: this.people().filter((p) => this.onRecord().get(p.user.id) !== true).length + (this.implicitMe() && this.onRecord().get(this.me) === false ? 1 : 0),
    isMe: this.others() === 0,
  }));
  private lastRecord: string | null | undefined;

  constructor() {
    effect(() => {
      const [record, hidden] = [this.record(), this.hiddenRecord()];
      untracked(() => {
        // Another record is another question: an earlier answer does not carry over.
        if (this.lastRecord !== undefined && this.lastRecord !== (record?.id ?? null)) this.audience.set(null);
        this.lastRecord = record?.id ?? null;
        this.recordPeople.set(null);
        this.onRecord.set(new Map());
        if (record) void this.count(record);
        else if (!hidden) this.audience.set('named');
      });
    });
  }

  protected ltr(s: string): string { return isolateLtr(s); }
  protected text(w: WhoWillSee): string {
    const params = typeof w.params['reference'] === 'string' ? { ...w.params, reference: isolateLtr(w.params['reference']) } : w.params;
    return this.language.t(w.key, params) + (w.manager ? this.language.t('documents.who.manager') : '');
  }

  /** People who can be named; someone who can't shows as such, without the reason. */
  protected readonly search = (q: string): Observable<PickOption[]> => this.api.people(q, this.record(), this.documentId()).pipe(map((r) => {
    this.learn(r);
    return r.people.map((p) => ({ ...p, blocked: !p.canBeNamed }));
  }));

  protected onPeople(list: PersonOption[]): void {
    this.people.set(list);
    if (this.others()) this.onlyMe.set(false);
  }

  private answered(): boolean { return this.audience() === 'record' || !this.askOnlyMe() || this.others() > 0 || this.onlyMe(); }

  private async count(record: AudienceRecord): Promise<void> {
    const r = await firstValueFrom(this.api.people('', record, this.documentId())).catch(() => null);
    if (!r || this.record()?.id !== record.id) return;
    this.learn(r);
    this.recordPeople.set(r.recordPeople);
    if (r.recordPeople === 0) this.audience.set('named');
  }

  private learn(r: DocumentPeopleOptions): void { this.onRecord.update((m) => new Map([...m, ...r.people.map((p) => [p.user.id, p.onRecord] as const)])); }
}

/** The answer in the shape the rules check. */
export function audienceAnswer(audience: DocumentAudience | null, people: readonly PersonOption[], onlyMe: boolean, me: string): AudienceAnswer {
  return { audience, others: people.filter((p) => p.user.id !== me).length, onlyMe };
}
