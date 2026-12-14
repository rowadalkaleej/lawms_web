import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../i18n/error-message';
import { LanguageService } from '../i18n/language.service';
import { TranslatePipe } from '../i18n/translate.pipe';
import { AvailabilityApi, SetAvailabilityRequest } from './availability.api';

export interface AvailabilityDialogData {
  /** Omitted: the signed-in user's own availability. */
  userId?: string;
  name?: string;
  isAvailable: boolean;
  availableFrom: string | null;
}

/** yyyy-MM-dd in local time, offset by days. */
export function localDate(offsetDays = 0, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The return date is optional, after today, at most one year ahead (API rule Availability.DateInvalid). */
export function returnDateError(value: string, now = new Date()): 'past' | 'tooFar' | null {
  if (!value) return null;
  if (value < localDate(1, now)) return 'past';
  if (value > localDate(365, now)) return 'tooFar';
  return null;
}

@Component({
  selector: 'lawms-availability-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ (data.userId ? 'availability.titleFor' : 'availability.titleMine') | t: { name: data.name ?? '' } }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
        <mat-button-toggle-group formControlName="isAvailable" class="choice" [attr.aria-label]="'availability.status' | t">
          <mat-button-toggle [value]="true" data-testid="availability-on">{{ 'availability.available' | t }}</mat-button-toggle>
          <mat-button-toggle [value]="false" data-testid="availability-off">{{ 'availability.away' | t }}</mat-button-toggle>
        </mat-button-toggle-group>
        @if (!form.controls.isAvailable.value) {
          <mat-form-field appearance="outline" class="full">
            <mat-label>{{ 'availability.returnDate' | t }} ({{ 'common.optional' | t }})</mat-label>
            <input matInput type="date" formControlName="availableFrom" [min]="min" [max]="max" data-testid="availability-date" />
            <mat-hint>{{ 'availability.returnHint' | t }}</mat-hint>
          </mat-form-field>
          @if (dateError(); as de) { <p class="bad" role="alert">{{ 'availability.date_' + de | t }}</p> }
        }
        <p class="muted">{{ 'availability.note' | t }}</p>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
        <button mat-flat-button class="lawms-cta" type="submit" [disabled]="busy()" data-testid="availability-save">{{ 'common.save' | t }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .choice { margin: 8px 0 18px; }
    .full { width: 100%; }
    .muted { color: var(--lawms-muted); font-size: 13px; margin: 4px 0 0; line-height: 1.6; }
    .bad { color: var(--lawms-red-text); font-size: 13px; margin: -6px 0 8px; }
  `,
})
export class AvailabilityDialogComponent {
  private readonly api = inject(AvailabilityApi);
  private readonly language = inject(LanguageService);
  private readonly ref = inject(MatDialogRef<AvailabilityDialogComponent, SetAvailabilityRequest>);
  protected readonly data = inject<AvailabilityDialogData>(MAT_DIALOG_DATA);
  protected readonly min = localDate(1);
  protected readonly max = localDate(365);
  protected readonly form = new FormGroup({
    isAvailable: new FormControl(this.data.isAvailable, { nonNullable: true }),
    availableFrom: new FormControl(this.data.availableFrom ?? '', { nonNullable: true }),
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly dateError = signal<'past' | 'tooFar' | null>(null);

  protected async save(): Promise<void> {
    const v = this.form.getRawValue();
    const de = v.isAvailable ? null : returnDateError(v.availableFrom);
    this.dateError.set(de);
    if (de) return;
    const body: SetAvailabilityRequest = { isAvailable: v.isAvailable, availableFrom: v.isAvailable ? null : v.availableFrom || null };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.data.userId ? this.api.setForUser(this.data.userId, body) : this.api.setMine(body));
      this.ref.close(body);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
