import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { WorkItemsApi } from '../data/work-items.api';
import { Confidentiality, LEVELS, PersonOption, WorkItemDetail, WorkItemPerson } from '../data/work-item.models';
import { PersonComponent } from '../shared/chips';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';

const LEVEL_ICON = { internal: 'globe', restricted: 'lock' } as const;
const rank = (l: Confidentiality) => LEVELS.indexOf(l);

/**
 * Confidentiality and people (design row 6 B): the level, the members and viewers, and a live
 * "Who can see this item?" list, so changing to restricted shows exactly who keeps access before saving.
 */
@Component({
  selector: 'lawms-wi-access-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatRadioModule, TranslatePipe, IconComponent, PersonComponent, PersonPickerComponent],
  template: `
    <p class="ref ltr">{{ item().reference }}</p>
    @if (canLevel()) {
      <section class="box">
        <h3>{{ 'workItems.fields.confidentiality' | t }}</h3>
        <mat-radio-group [ngModel]="level()" (ngModelChange)="level.set($event)" class="lv-grid">
          @for (l of LEVELS; track l) {
            <mat-radio-button [value]="l" [class]="'lv lv-' + l" [class.on]="level() === l" [attr.data-testid]="'access-level-' + l">
              <span class="lt"><span class="ln"><lawms-icon [name]="LEVEL_ICON[l]" [size]="15" />{{ 'workItems.level.' + l | t }}</span><small>{{ 'workItems.levelHelp.' + l | t }}</small></span>
            </mat-radio-button>
          }
        </mat-radio-group>
        @if (lowering()) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'workItems.access.lowerReason' | t }}</mat-label>
            <input matInput maxlength="1000" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="access-reason" />
            <mat-hint>{{ 'workItems.access.lowerHint' | t }}</mat-hint>
          </mat-form-field>
        }
      </section>
    }
    @if (canPeople()) {
      <section class="box">
        <h3>{{ 'workItems.people.title' | t }}</h3>
        <lawms-wi-person-picker label="workItems.people.members" [selected]="members()" (selectedChange)="members.set($event)" [exclude]="excludeFor('members')" [permission]="pickPermission()" testId="access-members" />
        @if (level() !== 'internal') {
          <lawms-wi-person-picker label="workItems.people.viewers" [selected]="viewers()" (selectedChange)="viewers.set($event)" [exclude]="excludeFor('viewers')" [permission]="pickPermission()" testId="access-viewers" />
        }
        @if (creatorRemovable()) {
          <mat-checkbox [ngModel]="removeCreator()" (ngModelChange)="removeCreator.set($event)" data-testid="access-remove-creator">{{ 'workItems.access.removeCreator' | t }}</mat-checkbox>
        }
        @if (removing()) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'workItems.access.removeReason' | t }}@if (!removeCreator()) { ({{ 'common.optional' | t }})}</mat-label>
            <input matInput maxlength="1000" [ngModel]="removeReason()" (ngModelChange)="removeReason.set($event)" data-testid="access-remove-reason" />
          </mat-form-field>
        }
      </section>
    }
    @if (alone()) {
      <mat-checkbox [ngModel]="onlyMe()" (ngModelChange)="onlyMe.set($event)" data-testid="access-only-me">{{ 'workItems.create.onlyMe' | t }}</mat-checkbox>
    }
    <section class="box" data-testid="who-can-see">
      <h3>{{ 'workItems.access.whoTitle' | t }}</h3>
      <p class="who">{{ 'workItems.access.who.' + level() | t: { count: whoList().length } }}</p>
      @if (level() === 'restricted' && level() !== item().confidentiality) {
        <div class="lawms-alert warn" role="note"><lawms-icon name="lock" [size]="16" />{{ 'workItems.access.restrictedWarn' | t }}</div>
      }
      <ul class="people">
        @for (p of whoList(); track p.id) {
          <li><lawms-wi-person [user]="p.user" [size]="32" [sub]="'workItems.role.' + p.role | t" />
            @if (!p.isAvailable) { <span class="lawms-badge away"><span class="dot"></span>{{ 'availability.away' | t }}</span> }</li>
        }
      </ul>
    </section>
    @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    <div class="foot">
      <button mat-button type="button" (click)="done()()">{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy() || !dirty() || !valid()" (click)="save()" data-testid="access-save">{{ 'common.save' | t }}</button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; min-height: 100%; }
    .ref { margin: 0; color: var(--lawms-muted); font-size: 13px; }
    .box { border: 1px solid var(--lawms-line); border-radius: 18px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    h3 { margin: 0; font-size: 16px; }
    .lv-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .lv { display: flex; gap: 2px; align-items: flex-start; border: 1px solid #c9d3e3; border-radius: 16px; padding: 8px 6px 10px 2px; cursor: pointer; }
    .lv.on { border: 2px solid var(--lawms-navy); background: #f6f9fe; }
    .lt { display: flex; flex-direction: column; gap: 2px; padding-top: 10px; }
    .ln { display: inline-flex; gap: 5px; align-items: center; font-weight: 600; }
    .lv-restricted .ln { color: var(--lawms-red-text); }
    .lt small { font-size: 12px; color: var(--lawms-muted); line-height: 1.5; }
    mat-form-field { width: 100%; }
    .who { margin: 0; color: var(--lawms-muted); font-size: 14px; line-height: 1.6; }
    .people { list-style: none; margin: 0; padding: 0; }
    .people li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--lawms-line); }
    .foot { position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: 10px; padding: 12px 0; background: #fff; margin-top: auto; }
    @media (max-width: 560px) { .lv-grid { grid-template-columns: 1fr; } }
  `,
})
export class AccessPanelComponent {
  readonly item = input.required<WorkItemDetail>();
  /** Called after save or cancel (reopens the item where it was). */
  readonly done = input.required<() => void>();

  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  private readonly auth = inject(AuthStore);
  protected readonly LEVELS = LEVELS;
  protected readonly LEVEL_ICON = LEVEL_ICON;
  protected readonly level = signal<Confidentiality>('internal');
  protected readonly reason = signal('');
  protected readonly members = signal<PersonOption[]>([]);
  protected readonly viewers = signal<PersonOption[]>([]);
  protected readonly removeCreator = signal(false);
  protected readonly removeReason = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private initialised = false;

  protected readonly canLevel = computed(() => this.item().allowedActions.includes('change_confidentiality'));
  protected readonly canPeople = computed(() => this.item().allowedActions.includes('manage_people'));
  protected readonly lowering = computed(() => rank(this.level()) < rank(this.item().confidentiality));
  private readonly before = computed(() => ({
    members: this.ids(this.item().people, 'member'), viewers: this.ids(this.item().people, 'viewer'),
  }));
  protected readonly creatorRow = computed(() => this.item().people.find((p) => p.role === 'creator') ?? null);
  protected readonly creatorRemovable = computed(() => this.level() === 'restricted' && this.item().confidentiality === 'restricted' && !!this.creatorRow());
  protected readonly removing = computed(() => {
    const now = new Set([...this.members(), ...this.viewers()].map((p) => p.user.id));
    const b = this.before();
    return this.removeCreator() || [...b.members, ...b.viewers].some((id) => !now.has(id));
  });
  protected readonly peopleChanged = computed(() => {
    const b = this.before();
    const m = this.members().map((p) => p.user.id).sort().join();
    const v = this.viewers().map((p) => p.user.id).sort().join();
    return m !== [...b.members].sort().join() || v !== [...b.viewers].sort().join() || this.removeCreator();
  });
  protected readonly dirty = computed(() => this.level() !== this.item().confidentiality || this.peopleChanged());

  /** Who will be able to open the item with the choices on screen. */
  protected readonly whoList = computed(() => {
    const item = this.item();
    const rows: (WorkItemPerson & { id: string })[] = [{ user: item.owner, role: 'owner', isAvailable: item.people.find((p) => p.role === 'owner')?.isAvailable ?? true, addedAt: '', id: item.owner.id }];
    for (const p of this.members()) rows.push({ user: p.user, role: 'member', isAvailable: p.isAvailable, addedAt: '', id: p.user.id });
    if (this.level() !== 'internal') for (const p of this.viewers()) rows.push({ user: p.user, role: 'viewer', isAvailable: p.isAvailable, addedAt: '', id: p.user.id });
    const creator = this.creatorRow();
    if (creator && !this.removeCreator() && !rows.some((r) => r.id === creator.user.id)) rows.push({ ...creator, id: creator.user.id });
    return rows;
  });

  protected readonly pickPermission = computed(() => (this.level() === 'internal' ? 'work_items.read' : null));
  protected readonly onlyMe = signal(false);
  /** Made restricted with nobody else on it: "only me" must be confirmed. */
  protected readonly alone = computed(() => this.level() === 'restricted' && this.item().confidentiality !== 'restricted'
    && !this.whoList().some((p) => p.id !== this.auth.user()?.id));

  constructor() {
    queueMicrotask(() => this.init());
  }

  protected excludeFor(list: 'members' | 'viewers'): string[] {
    const other = list === 'members' ? this.viewers() : this.members();
    return [this.item().owner.id, ...other.map((p) => p.user.id)];
  }

  protected valid(): boolean {
    if (this.alone() && !this.onlyMe()) return false;
    if (this.lowering() && this.reason().trim().length < 3) return false;
    if (this.removeCreator() && this.removeReason().trim().length < 3) return false;
    return true;
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    const item = this.item();
    try {
      let version = item.version;
      const setLevel = async () => {
        if (this.level() !== item.confidentiality) {
          version = (await firstValueFrom(this.api.setConfidentiality(item.id, this.level(), this.lowering() ? this.reason().trim() : null, version,
            { memberIds: this.members().map((p) => p.user.id), onlyMe: this.onlyMe() || this.viewers().length > 0 }))).version;
        }
      };
      const setPeople = async () => {
        if (this.peopleChanged()) {
          version = (await firstValueFrom(this.api.setPeople(item.id, {
            members: this.members().map((p) => p.user.id),
            viewers: this.viewers().map((p) => p.user.id),
            removalReason: this.removeReason().trim() || null, removeCreator: this.removeCreator(), version,
          }))).version;
        }
      };
      await setLevel();
      await setPeople();
      this.done()();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  private init(): void {
    if (this.initialised) return;
    this.initialised = true;
    const item = this.item();
    this.level.set(item.confidentiality);
    const toOption = (p: WorkItemPerson): PersonOption => ({ user: p.user, jobTitleEn: null, jobTitleAr: null, isAvailable: p.isAvailable });
    this.members.set(item.people.filter((p) => p.role === 'member').map(toOption));
    this.viewers.set(item.people.filter((p) => p.role === 'viewer').map(toOption));
  }

  private ids(people: WorkItemPerson[], role: string): string[] {
    return people.filter((p) => p.role === role).map((p) => p.user.id);
  }
}
