import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { InboxApi } from '../inbox/data/inbox.api';
import { InboxSettings } from '../inbox/data/inbox.models';
import { personName } from '../work-items/shared/chips';

/** Inbox settings (07 W5, 03-design §14): deadline prefill, recipients per send, forwarding, Completed tab window. */
@Component({
  selector: 'lawms-inbox-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSlideToggleModule, TranslatePipe],
  template: `
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (loaded()) {
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" data-testid="inbox-settings">
        <section class="lawms-card box">
          <h2>{{ 'inbox.settings.title' | t }}</h2>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'inbox.settings.defaultResponseWorkingDays' | t }}</mat-label>
            <input matInput type="number" formControlName="defaultResponseWorkingDays" min="0" max="30" data-testid="inbox-set-days" />
            <mat-hint>{{ 'inbox.settings.defaultResponseHint' | t }}</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'inbox.settings.maxRecipients' | t }}</mat-label>
            <input matInput type="number" formControlName="maxRecipients" min="1" max="50" data-testid="inbox-set-max" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'inbox.settings.completedTabDays' | t }}</mat-label>
            <input matInput type="number" formControlName="completedTabDays" min="7" max="365" />
          </mat-form-field>
          <mat-slide-toggle formControlName="allowForward" data-testid="inbox-set-forward">{{ 'inbox.settings.allowForward' | t }}</mat-slide-toggle>
        </section>
        <div class="foot">
          @if (updatedBy()) { <span class="muted">{{ 'workItems.settings.updated' | t: { name: updatedBy() } }}</span> }
          <button mat-flat-button type="submit" [disabled]="form.invalid || saving() || !form.dirty" data-testid="inbox-set-save">{{ 'common.save' | t }}</button>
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
export class InboxSettingsComponent {
  private readonly api = inject(InboxApi);
  private readonly language = inject(LanguageService);
  private readonly snack = inject(MatSnackBar);
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly updatedBy = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({
    defaultResponseWorkingDays: [0, [Validators.required, Validators.min(0), Validators.max(30)]],
    maxRecipients: [20, [Validators.required, Validators.min(1), Validators.max(50)]],
    allowForward: [true],
    completedTabDays: [90, [Validators.required, Validators.min(7), Validators.max(365)]],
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
      this.api.dropMeta();
      this.snack.open(this.language.t('workItems.settings.saved'), undefined, { duration: 3000 });
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  private apply(s: InboxSettings): void {
    this.form.reset({ defaultResponseWorkingDays: s.defaultResponseWorkingDays, maxRecipients: s.maxRecipients, allowForward: s.allowForward, completedTabDays: s.completedTabDays });
    this.updatedBy.set(personName(this.language, s.updatedBy));
    this.loaded.set(true);
  }
}
