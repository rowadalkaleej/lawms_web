import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { UserRoleChange } from '../admin.models';

/**
 * "n people: + Manager − Employee" (06-frontend §1). Used by the job title roles editor (many people)
 * and by the user form when the title changes (one person, `single`).
 */
@Component({
  selector: 'lawms-role-change-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AvatarComponent],
  template: `
    <div class="preview" data-testid="role-preview">
      @if (changed().length === 0) {
        <p class="none">{{ (single() ? 'jobTitles.preview.noneSingle' : 'jobTitles.preview.none') | t }}</p>
      } @else {
        @if (!single()) { <p class="head">{{ 'jobTitles.preview.count' | t: { n: changed().length } }}</p> }
        @if (wouldRemoveLastAdmin()) { <div class="lawms-alert error" role="alert"><span>{{ 'errors.User.LastAdministrator' | t }}</span></div> }
        <ul>
          @for (c of changed(); track c.user.id) {
            <li>
              @if (!single()) { <span class="who lawms-person"><lawms-avatar [userId]="c.user.id" [name]="name(c.user)" [gender]="c.user.gender" [photoVersion]="c.user.photoVersion" [size]="26" [decorative]="true" />{{ name(c.user) }}</span> } @else { <span class="who">{{ 'jobTitles.preview.single' | t }}</span> }
              <span class="roles">
                @for (r of c.added; track r.id) { <span class="lawms-chip add">+ {{ name(r) }}</span> }
                @for (r of c.removed; track r.id) { <span class="lawms-chip rem">− {{ name(r) }}</span> }
              </span>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .preview { border: 1px solid var(--lawms-line); border-radius: 14px; padding: 12px 14px; background: #fbfdff; }
    .head, .none { margin: 0 0 8px; font-size: 13px; color: var(--lawms-muted); }
    .none { margin: 0; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-height: 240px; overflow: auto; }
    li { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; font-size: 14px; }
    .who { font-weight: 500; min-width: 120px; }
    .roles { display: flex; gap: 6px; flex-wrap: wrap; }
    .add { background: #e3f5ea; color: var(--lawms-green-text); }
    .rem { background: #fdecec; color: var(--lawms-red-text); }
    .lawms-alert { margin-bottom: 8px; }
  `,
})
export class RoleChangePreviewComponent {
  readonly changes = input.required<UserRoleChange[]>();
  readonly single = input(false);
  readonly wouldRemoveLastAdmin = input(false);
  private readonly language = inject(LanguageService);

  protected readonly changed = computed(() => this.changes().filter((c) => c.added.length || c.removed.length));
  protected name(x: { fullNameAr?: string; fullNameEn?: string; nameAr?: string; nameEn?: string }): string {
    return this.language.pick(x.fullNameAr ?? x.nameAr, x.fullNameEn ?? x.nameEn);
  }
}
