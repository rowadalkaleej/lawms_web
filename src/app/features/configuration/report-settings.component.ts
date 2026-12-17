import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ReportSettings } from '../reports/data/report.models';
import { ReportsApi } from '../reports/data/reports.api';
import { personName } from '../work-items/shared/chips';

/** Report settings (03-design §18): working days to decide, "due soon" notice, files per report. */
@Component({
  selector: 'lawms-report-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  template: `
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (loaded()) {
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" data-testid="report-settings">
        <section class="lawms-card box">
          <h2>{{ 'reports.settings.title' | t }}</h2>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'reports.settings.decisionDays' | t }}</mat-label>
            <input matInput type="number" formControlName="decisionDays" min="1" max="30" data-testid="report-set-days" />
            <mat-hint>{{ 'reports.settings.decisionHint' | t }}</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'reports.settings.dueSoonDays' | t }}</mat-label>
            <input matInput type="number" formControlName="dueSoonDays" min="1" max="30" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'reports.settings.maxAttachments' | t }}</mat-label>
            <input matInput type="number" formControlName="maxAttachmentsPerReport" min="1" max="100" />
          </mat-form-field>
        </section>
        <div class="foot">
          @if (updatedBy()) { <span class="muted">{{ 'workItems.settings.updated' | t: { name: updatedBy() } }}</span> }
          <button mat-flat-button type="submit" [disabled]="form.invalid || saving() || !form.dirty" data-testid="report-set-save">{{ 'common.save' | t }}</button>
        </div>
      </form>
    }
  `,
  styles: `
    .grid { display: grid; grid-template-columns: minmax(0, 560px); gap: 16px; margin-top: 14px; }
    .box { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }
    .box h2 { margin: 0 0 4px; font-size: 17px; color: var(--lawms-navy); }
    .foot { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .muted { color: var(--lawms-muted); font-size: 13px; }
  `,
})
export class ReportSettingsComponent {
  private readonly api = inject(ReportsApi);
  private readonly language = inject(LanguageService);
  private readonly snack = inject(MatSnackBar);
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly updatedBy = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({
    decisionDays: [3, [Validators.required, Validators.min(1), Validators.max(30)]],
    dueSoonDays: [2, [Validators.required, Validators.min(1), Validators.max(30)]],
    maxAttachmentsPerReport: [20, [Validators.required, Validators.min(1), Validators.max(100)]],
  });

  constructor() {
    firstValueFrom(this.api.settings()).then((s) => this.apply(s)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.apply(await firstValueFrom(this.api.saveSettings(this.form.getRawValue())));
      this.snack.open(this.language.t('workItems.settings.saved'), undefined, { duration: 3000 });
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  private apply(s: ReportSettings): void {
    this.form.reset({ decisionDays: s.decisionDays, dueSoonDays: s.dueSoonDays, maxAttachmentsPerReport: s.maxAttachmentsPerReport });
    this.updatedBy.set(personName(this.language, s.updatedBy));
    this.loaded.set(true);
  }
}
