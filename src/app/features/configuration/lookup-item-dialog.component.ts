import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LookupItem, LookupsApi } from '../../core/lookups/lookups.api';

export interface LookupItemDialogData { listKey: string; listName: string; item?: LookupItem; }

/** Brand colours offered as quick picks; any #RRGGBB works. */
export const LOOKUP_COLORS = ['#264089', '#4DA7EC', '#1AA152', '#F68C1F', '#845BF7', '#ED51BF', '#C8372D', '#8AA39B'];

@Component({
  selector: 'lawms-lookup-item-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ (data.item ? 'configuration.editValue' : 'configuration.addValue') | t }} · {{ data.listName }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        @if (formError()) { <div class="lawms-alert error" role="alert"><span>{{ formError() }}</span></div> }
        <div class="grid">
          <mat-form-field appearance="outline"><mat-label>{{ 'configuration.nameAr' | t }}</mat-label>
            <input matInput dir="rtl" formControlName="nameAr" data-testid="lv-name-ar" />
            @if (errors()['nameAr']) { <mat-hint class="bad">{{ errors()['nameAr'] }}</mat-hint> } @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline"><mat-label>{{ 'configuration.nameEn' | t }}</mat-label>
            <input matInput dir="ltr" formControlName="nameEn" data-testid="lv-name-en" />
            @if (errors()['nameEn']) { <mat-hint class="bad">{{ errors()['nameEn'] }}</mat-hint> } @else { <mat-error>{{ 'common.required' | t }}</mat-error> }
          </mat-form-field>
          @if (!data.item) {
            <mat-form-field appearance="outline" class="full"><mat-label>{{ 'jobTitles.form.code' | t }} ({{ 'common.optional' | t }})</mat-label>
              <input matInput dir="ltr" formControlName="code" autocomplete="off" />
              <mat-hint>{{ 'jobTitles.form.codeHint' | t }}</mat-hint>
              @if (errors()['code']) { <mat-hint class="bad" align="end">{{ errors()['code'] }}</mat-hint> }
              @else if (form.controls.code.hasError('pattern')) { <mat-error>{{ 'jobTitles.form.codeHint' | t }}</mat-error> }
            </mat-form-field>
          }
          <div class="full colors">
            <span id="color-label">{{ 'configuration.color' | t }}</span>
            <div class="swatches" role="radiogroup" aria-labelledby="color-label">
              <button type="button" role="radio" class="sw none" [attr.aria-checked]="!form.controls.color.value" (click)="form.controls.color.setValue('')" [attr.aria-label]="'configuration.noColor' | t">∅</button>
              @for (c of colors; track c) {
                <button type="button" role="radio" class="sw" [style.background]="c" [attr.aria-checked]="form.controls.color.value.toUpperCase() === c" (click)="form.controls.color.setValue(c)" [attr.aria-label]="c"></button>
              }
              <input class="hex ltr" formControlName="color" placeholder="#RRGGBB" [attr.aria-label]="'configuration.color' | t" />
            </div>
            @if (form.controls.color.hasError('pattern') || errors()['color']) { <small class="bad">{{ errors()['color'] || ('configuration.colorRule' | t) }}</small> }
          </div>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
        <button mat-flat-button class="lawms-cta" type="submit" [disabled]="busy()" data-testid="lv-save">{{ (data.item ? 'common.save' : 'common.create') | t }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; padding-top: 8px; }
    .full { grid-column: 1 / -1; }
    .bad { color: var(--lawms-red-text); }
    .colors { display: flex; flex-direction: column; gap: 8px; font-size: 14px; font-weight: 500; }
    .swatches { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .sw { width: 30px; height: 30px; border-radius: 10px; border: 2px solid transparent; cursor: pointer; padding: 0; }
    .sw[aria-checked='true'] { border-color: var(--lawms-ink); box-shadow: 0 0 0 2px #fff inset; }
    .sw.none { background: #fff; border-color: var(--lawms-line); color: var(--lawms-muted); }
    .sw.none[aria-checked='true'] { border-color: var(--lawms-ink); }
    .hex { width: 100px; height: 32px; border: 1px solid var(--lawms-line); border-radius: 10px; padding: 0 8px; font: inherit; font-size: 13px; }
    @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class LookupItemDialogComponent {
  private readonly api = inject(LookupsApi);
  private readonly language = inject(LanguageService);
  private readonly ref = inject(MatDialogRef<LookupItemDialogComponent, boolean>);
  protected readonly data = inject<LookupItemDialogData>(MAT_DIALOG_DATA);
  protected readonly colors = LOOKUP_COLORS;
  protected readonly busy = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly formError = signal('');
  protected readonly form = new FormGroup({
    nameAr: new FormControl(this.data.item?.nameAr ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    nameEn: new FormControl(this.data.item?.nameEn ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^[a-z][a-z0-9_]{1,49}$/)] }),
    color: new FormControl(this.data.item?.color ?? '', { nonNullable: true, validators: [Validators.pattern(/^#[0-9A-Fa-f]{6}$/)] }),
  });

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const fields = { nameAr: v.nameAr.trim(), nameEn: v.nameEn.trim(), color: v.color.trim() || null };
    this.busy.set(true);
    this.errors.set({});
    this.formError.set('');
    try {
      if (this.data.item) await firstValueFrom(this.api.update(this.data.listKey, this.data.item.id, fields));
      else await firstValueFrom(this.api.create(this.data.listKey, { ...fields, code: v.code.trim() || null }));
      this.ref.close(true);
    } catch (e) {
      const f = fieldErrors(e);
      this.errors.set(f);
      if (!Object.keys(f).length) this.formError.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
