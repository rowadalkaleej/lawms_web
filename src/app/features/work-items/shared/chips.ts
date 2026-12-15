import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { formatDate } from '../../../core/util/format';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { UserReference } from '../../admin/admin.models';
import { CategoryRef, Confidentiality, WorkItemPriority, WorkItemStatus } from '../data/work-item.models';

/** Status chip (design picks: one row of chips under the title, never repeated in the details). */
@Component({
  selector: 'lawms-wi-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip" [class]="'st-' + status()" data-testid="wi-status">{{ language.t('workItems.status.' + status()) }}</span>`,
})
export class StatusChipComponent {
  readonly status = input.required<WorkItemStatus>();
  protected readonly language = inject(LanguageService);
}

@Component({
  selector: 'lawms-wi-priority',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip" [class]="'pr-' + priority()" data-testid="wi-priority">{{ language.t('workItems.priority.' + priority()) }}</span>`,
})
export class PriorityChipComponent {
  readonly priority = input.required<WorkItemPriority>();
  protected readonly language = inject(LanguageService);
}

const LEVEL_ICON: Record<Confidentiality, IconName> = { internal: 'globe', confidential: 'eye', restricted: 'lock' };

/** Confidentiality chip; `quiet` hides "internal" (lists only mark the stricter levels). */
@Component({
  selector: 'lawms-wi-level',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `@if (!quiet() || level() !== 'internal') {
    <span class="wi-chip" [class]="'cf-' + level()" data-testid="wi-level"><lawms-icon [name]="icon()" [size]="13" />{{ language.t('workItems.level.' + level()) }}</span>
  }`,
})
export class LevelChipComponent {
  readonly level = input.required<Confidentiality>();
  readonly quiet = input(false);
  protected readonly language = inject(LanguageService);
  protected readonly icon = computed(() => LEVEL_ICON[this.level()]);
}

@Component({
  selector: 'lawms-wi-category',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip cat" data-testid="wi-category">@if (category().color) {<span class="cdot" [style.background]="category().color"></span>}{{ language.pick(category().nameAr, category().nameEn) }}</span>`,
})
export class CategoryChipComponent {
  readonly category = input.required<CategoryRef>();
  protected readonly language = inject(LanguageService);
}

/** Due date; red with a clock when overdue. */
@Component({
  selector: 'lawms-wi-due',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `<span class="due" [class.overdue]="overdue()">@if (overdue()) {<lawms-icon name="clock" [size]="14" />}{{ text() }}</span>`,
  styles: `.due { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; } .due.overdue { color: var(--lawms-red-text); font-weight: 600; }`,
})
export class DueComponent {
  readonly date = input.required<string>();
  readonly overdue = input(false);
  private readonly language = inject(LanguageService);
  protected readonly text = computed(() => formatDate(`${this.date()}T00:00:00`, this.language.lang()));
}

/** A person with their photo or default avatar (feature 03 rule: everywhere a person shows). */
@Component({
  selector: 'lawms-wi-person',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarComponent],
  template: `@if (user(); as u) {
    <span class="lawms-person"><lawms-avatar [userId]="u.id" [name]="name()" [gender]="u.gender" [photoVersion]="u.photoVersion" [size]="size()" [decorative]="true" />
      <span class="pn"><span class="nm">{{ name() }}</span>@if (sub()) {<span class="sub">{{ sub() }}</span>}</span></span>
  }`,
  styles: `
    :host { display: inline-flex; min-width: 0; }
    .pn { display: flex; flex-direction: column; min-width: 0; }
    .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { font-size: 12.5px; color: var(--lawms-muted); }
  `,
})
export class PersonComponent {
  readonly user = input<UserReference | null | undefined>(null);
  readonly size = input(28);
  readonly sub = input('');
  private readonly language = inject(LanguageService);
  protected readonly name = computed(() => { const u = this.user(); return u ? this.language.pick(u.fullNameAr, u.fullNameEn) : ''; });
}

export function personName(language: LanguageService, u: UserReference | null | undefined): string {
  return u ? language.pick(u.fullNameAr, u.fullNameEn) : '';
}

export const CHIPS = [StatusChipComponent, PriorityChipComponent, LevelChipComponent, CategoryChipComponent, DueComponent, PersonComponent] as const;
