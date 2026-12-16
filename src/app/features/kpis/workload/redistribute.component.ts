import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatShortDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { PersonOption } from '../../work-items/data/work-item.models';
import { KpiApi } from '../data/kpi.api';
import { AssignCandidate, PersonWorkload, RedistributeChange, RedistributeRefusal, WorkloadTask } from '../data/kpi.models';
import { LoadChipComponent } from '../shared/kpi-chips';

interface Line { task: WorkloadTask; checked: boolean; to: string | null; picked: PersonOption[]; }

/**
 * Redistribute a person's open tasks (design row 4 A, changed to a side panel on review): one row per task with a
 * person picker showing each candidate's load (X9). Apply sends one request; it is all or nothing, so a 409 shows the
 * refused rows and changes nothing.
 */
@Component({
  selector: 'lawms-redistribute',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatSelectModule, IconComponent, AvatarComponent, PersonPickerComponent, LoadChipComponent],
  template: `
    <p class="note"><lawms-icon name="info" [size]="15" />{{ t('workload.redistributeNote') }}</p>
    <h3 class="sub">{{ t('workload.redistributeOf', { name: owner() }) }}</h3>
    <div class="scroll">
      <table class="tbl" data-testid="redistribute-table">
        <thead><tr><th><span class="visually-hidden">{{ t('workload.choose') }}</span></th><th>{{ t('tasks.fields.title') }}</th><th>{{ t('tasks.fields.dueDate') }}</th><th>{{ t('workload.newAssignee') }}</th></tr></thead>
        <tbody>
          @for (l of lines(); track l.task.id; let i = $index) {
            <tr [class.refused]="refusal(l.task.id)" data-testid="redistribute-row">
              <td><input type="checkbox" [checked]="l.checked" (change)="toggle(i)" [attr.aria-label]="l.task.title" /></td>
              <td><strong class="tt">{{ l.task.title }}</strong><small class="muted"><span class="ltr">{{ l.task.reference }}</span> · {{ t('tasks.complexity.' + l.task.complexity) }}</small>
                @if (refusal(l.task.id); as r) { <small class="err" role="alert">{{ reason(r) }}</small> }</td>
              <td class="due" [class.red]="l.task.overdue">{{ l.task.dueDate ? day(l.task.dueDate) : '—' }}</td>
              <td class="pick">
                @if (useCandidates) {
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="sel">
                    <mat-select [ngModel]="l.to" (ngModelChange)="setTo(i, $event)" [placeholder]="t('workload.noChange')" [attr.data-testid]="'redistribute-pick-' + i">
                      <mat-select-trigger>@if (candidate(l.task.id, l.to); as c) { <span class="opt"><lawms-avatar [userId]="c.person.user.id" [name]="cname(c)" [gender]="c.person.user.gender" [photoVersion]="c.person.user.photoVersion" [size]="22" [decorative]="true" />{{ cname(c) }}<lawms-load-chip [level]="c.loadLevel" [percent]="c.loadPercent" /></span> }</mat-select-trigger>
                      <mat-option [value]="null">{{ t('workload.noChange') }}</mat-option>
                      @for (c of candidatesFor(l.task.id); track c.person.user.id) {
                        <mat-option [value]="c.person.user.id" data-testid="candidate-option"><span class="opt">
                          <lawms-avatar [userId]="c.person.user.id" [name]="cname(c)" [gender]="c.person.user.gender" [photoVersion]="c.person.user.photoVersion" [size]="26" [decorative]="true" />
                          <span>{{ cname(c) }}</span><lawms-load-chip [level]="c.loadLevel" [percent]="c.loadPercent" />
                          @if (!c.person.available) { <span class="away">{{ t('availability.away') }}</span> }
                          @if (!c.onItem) { <span class="add">{{ t('workload.willBeAdded') }}</span> }
                        </span></mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                } @else {
                  <lawms-wi-person-picker [selected]="l.picked" (selectedChange)="setPicked(i, $event)" [max]="1" label="workload.newAssignee" permission="tasks.read" />
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    <div class="foot">
      <button mat-button type="button" (click)="panel.close()">{{ t('common.cancel') }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="busy() || !changes().length" (click)="apply()" data-testid="redistribute-apply">
        <lawms-icon name="check" [size]="16" class="gap" />{{ t('workload.apply', { n: changes().length }) }}</button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    .note { display: flex; gap: 6px; align-items: center; margin: 0; font-size: 13px; color: var(--lawms-muted); }
    .sub { margin: 0; font-size: 16px; color: var(--lawms-navy); }
    .scroll { overflow-x: auto; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 8px; border-bottom: 1px solid var(--lawms-line); }
    .tbl td { padding: 10px 8px; border-bottom: 1px solid var(--lawms-line); vertical-align: middle; }
    .tt { display: block; font-weight: 500; } .muted { display: block; color: var(--lawms-muted); font-size: 12px; }
    .err { display: block; color: var(--lawms-red-text); font-size: 12.5px; margin-top: 4px; }
    .refused td { background: #fff6f6; }
    .due { white-space: nowrap; } .red { color: var(--lawms-red-text); font-weight: 700; }
    .pick { min-width: 240px; } .sel { width: 100%; }
    .opt { display: inline-flex; align-items: center; gap: 8px; }
    .away { font-size: 11.5px; background: #f1f3f7; color: var(--lawms-muted); border-radius: 999px; padding: 1px 8px; }
    .add { font-size: 11.5px; background: #feebdb; color: var(--lawms-orange-text); border-radius: 999px; padding: 1px 8px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--lawms-line); padding-top: 12px; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class RedistributeComponent {
  readonly workload = input.required<PersonWorkload>();
  private readonly api = inject(KpiApi);
  private readonly snack = inject(MatSnackBar);
  protected readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly useCandidates = inject(AuthStore).has(P.workload.view);
  protected readonly lines = signal<Line[]>([]);
  private readonly candidates = signal<Record<string, AssignCandidate[]>>({});
  protected readonly refused = signal<RedistributeRefusal[]>([]);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      const w = this.workload();
      this.lines.set(w.openTasks.map((task) => ({ task, checked: true, to: null, picked: [] })));
      if (this.useCandidates) void this.loadCandidates(w.openTasks);
    });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected readonly owner = computed(() => { const u = this.workload().summary.person.user; return this.language.pick(u.fullNameAr, u.fullNameEn); });
  protected day(v: string): string { return formatShortDate(v, this.language.lang()); }
  protected cname(c: AssignCandidate): string { return this.language.pick(c.person.user.fullNameAr, c.person.user.fullNameEn); }
  protected candidatesFor(taskId: string): AssignCandidate[] {
    const me = this.workload().summary.person.user.id;
    return (this.candidates()[taskId] ?? []).filter((c) => c.person.user.id !== me);
  }
  protected candidate(taskId: string, id: string | null): AssignCandidate | undefined { return id ? this.candidates()[taskId]?.find((c) => c.person.user.id === id) : undefined; }
  protected refusal(taskId: string): RedistributeRefusal | undefined { return this.refused().find((r) => r.taskId === taskId); }
  protected reason(r: RedistributeRefusal): string { const k = `errors.${r.reason}`; return this.language.has(k) ? this.language.t(k) : r.reason; }

  protected toggle(i: number): void { this.lines.update((ls) => ls.map((l, j) => (j === i ? { ...l, checked: !l.checked } : l))); }
  protected setTo(i: number, to: string | null): void { this.lines.update((ls) => ls.map((l, j) => (j === i ? { ...l, to } : l))); }
  protected setPicked(i: number, picked: PersonOption[]): void { this.lines.update((ls) => ls.map((l, j) => (j === i ? { ...l, picked, to: picked[0]?.user.id ?? null } : l))); }

  protected readonly changes = computed<RedistributeChange[]>(() => this.lines()
    .filter((l) => l.checked && l.to)
    .map((l) => ({ taskId: l.task.id, assigneeId: l.to, version: l.task.version, confirmAddToWorkItem: this.candidate(l.task.id, l.to)?.onItem === false })));

  protected async apply(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.refused.set([]);
    try {
      const r = await firstValueFrom(this.api.redistribute(this.changes()));
      this.snack.open(this.t('workload.reassigned', { n: r.reassigned }), undefined, { duration: 3000 });
      this.panel.close();
    } catch (e) {
      const rows = e instanceof ApiError ? (e.extras['rows'] as RedistributeRefusal[] | undefined) : undefined;
      if (rows?.length) { this.refused.set(rows); this.error.set(this.t('workload.refused')); }
      else this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  private async loadCandidates(tasks: WorkloadTask[]): Promise<void> {
    const out: Record<string, AssignCandidate[]> = {};
    await Promise.all(tasks.slice(0, 50).map(async (t) => {
      try { out[t.id] = await firstValueFrom(this.api.candidates({ taskId: t.id })); } catch { out[t.id] = []; }
    }));
    this.candidates.set(out);
  }
}
