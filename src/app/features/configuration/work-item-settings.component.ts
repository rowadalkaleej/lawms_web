import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { WorkItemSettings } from '../work-items/data/work-item.models';
import { WorkItemsApi } from '../work-items/data/work-items.api';
import { personName } from '../work-items/shared/chips';

/** File kinds the API knows (WorkItemValues.AttachmentKinds). */
export const ATTACHMENT_KINDS = ['pdf', 'word', 'excel', 'powerpoint', 'markdown', 'text', 'csv', 'image'] as const;

/** Work item settings (05 03-design §12, 09 §7, 11 §4): one form, saved at once. */
@Component({
  selector: 'lawms-work-item-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatRadioModule,
    MatSlideToggleModule, TranslatePipe],
  template: `
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (loaded()) {
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" data-testid="wi-settings">
        <section class="lawms-card box">
          <h2>{{ 'workItems.settings.lifecycle' | t }}</h2>
          <span class="lbl" id="wi-set-approval">{{ 'workItems.settings.closureApproval' | t }}</span>
          <mat-radio-group formControlName="closureApproval" class="radios" aria-labelledby="wi-set-approval">
            <mat-radio-button value="one_stage" data-testid="wi-set-approval-one">{{ 'workItems.settings.approvalOne' | t }}</mat-radio-button>
            <mat-radio-button value="none" data-testid="wi-set-approval-none">{{ 'workItems.settings.approvalNone' | t }}</mat-radio-button>
          </mat-radio-group>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'workItems.settings.defaultDueDays' | t }}</mat-label>
            <input matInput type="number" formControlName="defaultDueDays" min="1" max="365" data-testid="wi-set-due-days" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'workItems.settings.restrictedViewAuditMinutes' | t }}</mat-label>
            <input matInput type="number" formControlName="restrictedViewAuditMinutes" min="0" max="1440" />
            <mat-hint>{{ 'workItems.settings.restrictedViewAuditHint' | t }}</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'workItems.settings.deleteAfterArchiveDays' | t }}</mat-label>
            <input matInput type="number" formControlName="deleteAfterArchiveDays" min="0" max="365" data-testid="wi-set-delete-days" />
            <mat-hint>{{ 'workItems.settings.deleteAfterArchiveHint' | t }}</mat-hint>
          </mat-form-field>
        </section>
        <section class="lawms-card box">
          <h2>{{ 'workItems.settings.files' | t }}</h2>
          <mat-slide-toggle formControlName="attachmentsEnabled" data-testid="wi-set-files-on">{{ 'workItems.settings.attachmentsEnabled' | t }}</mat-slide-toggle>
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'workItems.settings.maxFileMb' | t }}</mat-label>
              <input matInput type="number" formControlName="attachmentMaxFileMb" min="1" max="100" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'workItems.settings.maxFilesPerUpload' | t }}</mat-label>
              <input matInput type="number" formControlName="attachmentMaxFilesPerUpload" min="1" max="20" />
            </mat-form-field>
          </div>
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'workItems.settings.itemQuotaMb' | t }}</mat-label>
              <input matInput type="number" formControlName="attachmentItemQuotaMb" min="10" max="5000" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'workItems.settings.keepRemovedDays' | t }}</mat-label>
              <input matInput type="number" formControlName="attachmentKeepRemovedDays" min="1" max="365" />
            </mat-form-field>
          </div>
          <span class="lbl" id="wi-set-kinds">{{ 'workItems.settings.allowedKinds' | t }}</span>
          <div class="kinds" role="group" aria-labelledby="wi-set-kinds">
            @for (k of kinds; track k) {
              <mat-checkbox [checked]="!disabled().has(k)" (change)="toggleKind(k, $event.checked)" [attr.data-kind]="k">
                {{ 'workItems.files.kind.' + k | t }}
              </mat-checkbox>
            }
          </div>
        </section>
        <div class="foot">
          @if (updatedBy()) { <span class="muted">{{ 'workItems.settings.updated' | t: { name: updatedBy() } }}</span> }
          <button mat-flat-button type="submit" [disabled]="form.invalid || saving() || !form.dirty" data-testid="wi-set-save">{{ 'common.save' | t }}</button>
        </div>
      </form>
    }
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; margin-top: 14px; align-items: start; }
    .box { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }
    .box h2 { margin: 0 0 4px; font-size: 17px; color: var(--lawms-navy); }
    .lbl { font-size: 13px; color: var(--lawms-muted); }
    .radios { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
    .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .kinds { display: grid; grid-template-columns: repeat(2, 1fr); }
    .foot { grid-column: 1 / -1; display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .muted { color: var(--lawms-muted); font-size: 13px; }
    @media (max-width: 700px) { .row { grid-template-columns: 1fr; } }
  `,
})
export class WorkItemSettingsComponent {
  private readonly api = inject(WorkItemsApi);
  private readonly language = inject(LanguageService);
  private readonly snack = inject(MatSnackBar);
  protected readonly kinds = ATTACHMENT_KINDS;
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly disabled = signal(new Set<string>());
  protected readonly updatedBy = signal('');

  protected readonly form = inject(FormBuilder).nonNullable.group({
    closureApproval: ['one_stage' as 'none' | 'one_stage'],
    defaultDueDays: [14, [Validators.required, Validators.min(1), Validators.max(365)]],
    restrictedViewAuditMinutes: [60, [Validators.required, Validators.min(0), Validators.max(1440)]],
    deleteAfterArchiveDays: [30, [Validators.required, Validators.min(0), Validators.max(365)]],
    attachmentsEnabled: [true],
    attachmentMaxFileMb: [25, [Validators.required, Validators.min(1), Validators.max(100)]],
    attachmentMaxFilesPerUpload: [10, [Validators.required, Validators.min(1), Validators.max(20)]],
    attachmentItemQuotaMb: [500, [Validators.required, Validators.min(10), Validators.max(5000)]],
    attachmentKeepRemovedDays: [30, [Validators.required, Validators.min(1), Validators.max(365)]],
  });

  constructor() {
    firstValueFrom(this.api.settings()).then((s) => this.apply(s)).catch((e) => this.error.set(errorMessage(this.language, e)));
  }

  protected toggleKind(kind: string, on: boolean): void {
    const next = new Set(this.disabled());
    if (on) next.delete(kind); else next.add(kind);
    this.disabled.set(next);
    this.form.markAsDirty();
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const s = await firstValueFrom(this.api.saveSettings({ ...this.form.getRawValue(), attachmentDisabledKinds: [...this.disabled()].sort() }));
      this.apply(s);
      this.snack.open(this.language.t('workItems.settings.saved'), undefined, { duration: 3000 });
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  private apply(s: WorkItemSettings): void {
    const { attachmentDisabledKinds, updatedBy } = s;
    this.form.reset({ closureApproval: s.closureApproval, defaultDueDays: s.defaultDueDays, restrictedViewAuditMinutes: s.restrictedViewAuditMinutes,
      deleteAfterArchiveDays: s.deleteAfterArchiveDays, attachmentsEnabled: s.attachmentsEnabled, attachmentMaxFileMb: s.attachmentMaxFileMb,
      attachmentMaxFilesPerUpload: s.attachmentMaxFilesPerUpload, attachmentItemQuotaMb: s.attachmentItemQuotaMb, attachmentKeepRemovedDays: s.attachmentKeepRemovedDays });
    this.disabled.set(new Set(attachmentDisabledKinds));
    this.updatedBy.set(personName(this.language, updatedBy));
    this.loaded.set(true);
  }
}
