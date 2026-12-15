import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { AdminApi } from '../admin/admin.api';
import { UserReference } from '../admin/admin.models';

/** Search active users by name or email and keep a list of picked people (chips). `max` 1 = a single pick. */
@Component({
  selector: 'lawms-user-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatAutocompleteModule, MatFormFieldModule, MatInputModule, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    @if (selected().length) {
      <ul class="chips">
        @for (u of selected(); track u.id) {
          <li class="lawms-chip lawms-person"><lawms-avatar [userId]="u.id" [name]="name(u)" [gender]="u.gender" [photoVersion]="u.photoVersion" [size]="20" [decorative]="true" /><span>{{ name(u) }}</span>
            <button type="button" (click)="remove(u)" [attr.aria-label]="('common.delete' | t) + ' ' + name(u)"><lawms-icon name="x" [size]="12" /></button></li>
        }
      </ul>
    }
    @if (selected().length < max()) {
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="field"><mat-label>{{ label() | t }}</mat-label>
        <input matInput [ngModel]="query()" (ngModelChange)="onInput($event)" [matAutocomplete]="ac" autocomplete="off" [attr.data-testid]="testId()" />
        <mat-autocomplete #ac="matAutocomplete" (optionSelected)="add($event.option.value)">
          @for (u of options(); track u.id) { <mat-option [value]="u"><span class="lawms-person"><lawms-avatar [userId]="u.id" [name]="name(u)" [gender]="u.gender" [photoVersion]="u.photoVersion" [size]="28" [decorative]="true" />{{ name(u) }}</span></mat-option> }
        </mat-autocomplete>
        <mat-hint>{{ 'audit.settings.searchHint' | t }}</mat-hint>
      </mat-form-field>
    }
  `,
  styles: `
    :host { display: block; }
    .chips { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .chips li { display: inline-flex; align-items: center; gap: 4px; }
    .chips button { border: 0; background: transparent; color: inherit; cursor: pointer; display: inline-flex; padding: 2px; border-radius: 6px; }
    .field { width: 100%; }
  `,
})
export class UserPickerComponent {
  readonly selected = model<UserReference[]>([]);
  readonly max = input(100);
  readonly label = input('audit.settings.addPerson');
  readonly exclude = input<string[]>([]);
  readonly testId = input('user-picker');

  private readonly api = inject(AdminApi);
  private readonly language = inject(LanguageService);
  protected readonly query = signal('');
  protected readonly options = signal<UserReference[]>([]);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
  }

  protected name(u: UserReference): string { return this.language.pick(u.fullNameAr, u.fullNameEn); }

  protected onInput(value: string | UserReference): void {
    if (typeof value !== 'string') return;
    this.query.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const q = value.trim();
      if (q.length < 2) { this.options.set([]); return; }
      try {
        const r = await firstValueFrom(this.api.users({ page: 1, pageSize: 10, search: q, isActive: true }));
        const taken = new Set([...this.selected().map((u) => u.id), ...this.exclude()]);
        this.options.set(r.items.filter((u) => !taken.has(u.id)).map((u) => ({ id: u.id, fullNameEn: u.fullNameEn, fullNameAr: u.fullNameAr, gender: u.gender, photoVersion: u.photoVersion })));
      } catch {
        this.options.set([]);
      }
    }, 250);
  }

  protected add(u: UserReference): void {
    if (!this.selected().some((x) => x.id === u.id)) this.selected.set([...this.selected(), u]);
    this.query.set('');
    this.options.set([]);
  }

  protected remove(u: UserReference): void {
    this.selected.set(this.selected().filter((x) => x.id !== u.id));
  }
}
