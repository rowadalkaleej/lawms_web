import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { KpiApi } from '../data/kpi.api';
import { KpiSettings, WorkloadRow } from '../data/kpi.models';
import { LoadBarComponent, LoadChipComponent } from '../shared/kpi-chips';
import { levelFor } from '../shared/kpi-format';
import { TargetsEditorComponent } from './targets-editor.component';

const PERIODS = ['last_30', 'last_90', 'last_180', 'this_month', 'last_month', 'this_year'];

/** Configuration tab "Workload & KPIs" (design row 9 B): sections with a live preview of load levels, then the targets (X3). */
@Component({
  selector: 'lawms-kpi-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, AvatarComponent, LoadBarComponent, LoadChipComponent, TargetsEditorComponent],
  template: `
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (loaded()) {
      <form [formGroup]="form" (ngSubmit)="save()" class="layout" data-testid="kpi-settings">
        <div class="col">
          <section class="lawms-card box">
            <h2>{{ t('kpi.settings.load') }}</h2>
            <div class="g3">
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.capacityPoints') }}</mat-label><input matInput type="number" formControlName="capacityPoints" data-testid="ks-capacity" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.weightSimple') }}</mat-label><input matInput type="number" formControlName="weightSimple" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.weightModerate') }}</mat-label><input matInput type="number" formControlName="weightModerate" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.weightComplex') }}</mat-label><input matInput type="number" formControlName="weightComplex" /></mat-form-field>
            </div>
          </section>
          <section class="lawms-card box">
            <h2>{{ t('kpi.settings.colours') }}</h2>
            <div class="g3">
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.lightBelow') }}</mat-label><input matInput type="number" formControlName="lightBelowPercent" data-testid="ks-light" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.highAbove') }}</mat-label><input matInput type="number" formControlName="highAbovePercent" data-testid="ks-high" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.dueSoonDays') }}</mat-label><input matInput type="number" formControlName="dueSoonDays" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.good') }}</mat-label><input matInput type="number" formControlName="goodRatePercent" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.warn') }}</mat-label><input matInput type="number" formControlName="warnRatePercent" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.minRecords') }}</mat-label><input matInput type="number" formControlName="minRecords" /><mat-hint>{{ t('kpi.settings.minRecordsHint') }}</mat-hint></mat-form-field>
            </div>
          </section>
          <section class="lawms-card box">
            <h2>{{ t('kpi.settings.alerts') }}</h2>
            <div class="g3">
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.overdueAlert') }}</mat-label><input matInput type="number" formControlName="overdueAlertCount" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.evaluationDays') }}</mat-label><input matInput type="number" formControlName="evaluationEditDays" /></mat-form-field>
              <mat-form-field appearance="outline"><mat-label>{{ t('kpi.settings.defaultPeriod') }}</mat-label>
                <mat-select formControlName="defaultPeriod">@for (p of periods; track p) { <mat-option [value]="p">{{ t('kpi.periods.' + p) }}</mat-option> }</mat-select></mat-form-field>
            </div>
            <mat-slide-toggle formControlName="digestEnabled" data-testid="ks-digest">{{ t('kpi.settings.digest') }}</mat-slide-toggle>
          </section>
          <div class="foot">
            @if (backfilled()) { <span class="muted">{{ t('kpi.settings.backfilled') }}</span> }
            <button mat-flat-button type="submit" [disabled]="form.invalid || saving() || !form.dirty" data-testid="ks-save">{{ t('common.save') }}</button>
          </div>
        </div>
        <aside class="lawms-card box preview" aria-live="polite">
          <h2>{{ t('kpi.settings.preview') }}</h2>
          @for (p of preview(); track p.id) {
            <div class="pv"><span class="who">@if (p.row) { <lawms-avatar [userId]="p.id" [name]="p.name" [gender]="p.row.person.user.gender" [photoVersion]="p.row.person.user.photoVersion" [size]="28" [decorative]="true" /> }<span>{{ p.name }}</span></span>
              <lawms-load-bar [counts]="p.counts" [capacity]="p.capacity" [width]="120" /><lawms-load-chip [level]="p.level" [percent]="p.percent" /></div>
          }
          <p class="muted">{{ t('kpi.settings.previewHint') }}</p>
        </aside>
      </form>
      <section class="lawms-card box"><h2>{{ t('kpi.targets.title') }}</h2><lawms-kpi-targets /></section>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; margin-top: 14px; }
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
    .col { display: flex; flex-direction: column; gap: 16px; }
    .box { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }
    .box h2 { margin: 0 0 4px; font-size: 17px; color: var(--lawms-navy); }
    .g3 { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 4px 12px; }
    .foot { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .muted { color: var(--lawms-muted); font-size: 13px; margin: 0; }
    .preview { position: sticky; top: 16px; }
    .pv { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--lawms-line); font-size: 13.5px; }
    .who { display: inline-flex; gap: 8px; align-items: center; min-width: 0; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .preview { position: static; } }
  `,
})
export class KpiSettingsComponent {
  private readonly api = inject(KpiApi);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  private readonly canWorkload = inject(AuthStore).has(P.workload.view);
  protected readonly periods = PERIODS;
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly backfilled = signal(false);
  private updatedAtUtc: string | null = null;
  private readonly team = signal<WorkloadRow[]>([]);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    capacityPoints: [20, [Validators.required, Validators.min(1), Validators.max(200)]],
    weightSimple: [1, [Validators.required, Validators.min(0), Validators.max(10)]],
    weightModerate: [2, [Validators.required, Validators.min(0), Validators.max(10)]],
    weightComplex: [3, [Validators.required, Validators.min(0), Validators.max(10)]],
    lightBelowPercent: [60, [Validators.required, Validators.min(1), Validators.max(300)]],
    highAbovePercent: [100, [Validators.required, Validators.min(1), Validators.max(300)]],
    dueSoonDays: [3, [Validators.required, Validators.min(1), Validators.max(30)]],
    minRecords: [5, [Validators.required, Validators.min(1), Validators.max(50)]],
    goodRatePercent: [85, [Validators.required, Validators.min(1), Validators.max(100)]],
    warnRatePercent: [70, [Validators.required, Validators.min(1), Validators.max(100)]],
    defaultPeriod: ['last_90', Validators.required],
    evaluationEditDays: [7, [Validators.required, Validators.min(0), Validators.max(30)]],
    overdueAlertCount: [5, [Validators.required, Validators.min(1), Validators.max(100)]],
    digestEnabled: [true],
  });
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  constructor() {
    firstValueFrom(this.api.settings()).then((s) => this.apply(s)).catch((e) => this.error.set(errorMessage(this.language, e)));
    if (this.canWorkload) firstValueFrom(this.api.workload()).then((w) => this.team.set(w.rows.slice(0, 5))).catch(() => undefined);
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }

  /** Load levels recomputed with the values in the form (people from the workload page, or examples). */
  protected readonly preview = computed(() => {
    const v = { ...this.form.getRawValue(), ...this.values() };
    const people = this.team().length
      ? this.team().map((r) => ({ id: r.person.user.id, name: this.language.pick(r.person.user.fullNameAr, r.person.user.fullNameEn), counts: r.openTasks, row: r as WorkloadRow | null, own: r.capacity }))
      : [{ simple: 2, moderate: 2, complex: 1 }, { simple: 3, moderate: 4, complex: 3 }, { simple: 4, moderate: 5, complex: 4 }].map((c, i) => ({ id: `ex${i}`, name: this.t('kpi.settings.example', { n: i + 1 }), counts: c, row: null, own: null }));
    return people.map((p) => {
      const capacity = p.row && p.own !== this.team()[0]?.capacity ? p.own ?? v.capacityPoints! : v.capacityPoints!;
      const points = p.counts.simple * v.weightSimple! + p.counts.moderate * v.weightModerate! + p.counts.complex * v.weightComplex!;
      const percent = capacity > 0 ? Math.round((points / capacity) * 100) : 0;
      return { ...p, capacity, percent, level: levelFor(percent, v.lightBelowPercent!, v.highAbovePercent!) };
    });
  });

  protected async save(): Promise<void> {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.apply(await firstValueFrom(this.api.saveSettings({ ...this.form.getRawValue(), updatedAtUtc: this.updatedAtUtc })));
      this.api.dropDefinitions();
      this.snack.open(this.t('workItems.settings.saved'), undefined, { duration: 3000 });
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  private apply(s: KpiSettings): void {
    const { backfilledAtUtc, updatedAtUtc, ...rest } = s;
    this.form.reset(rest);
    this.updatedAtUtc = updatedAtUtc;
    this.backfilled.set(!!backfilledAtUtc);
    this.loaded.set(true);
  }
}
