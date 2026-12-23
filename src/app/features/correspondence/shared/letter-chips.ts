import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { LetterDirection, LetterStatus, LetterType } from '../data/correspondence.models';

/** Letter status chip. */
@Component({
  selector: 'lawms-letter-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip" [class]="'cs-' + status()" data-testid="letter-status">{{ language.t('correspondence.status.' + status()) }}</span>`,
})
export class LetterStatusChipComponent {
  readonly status = input.required<LetterStatus>();
  protected readonly language = inject(LanguageService);
}

/** "Incoming", "Outgoing", or "Internal · received / sent", with an arrow for the direction. */
@Component({
  selector: 'lawms-letter-type',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `<span class="wi-chip type" data-testid="letter-type"><lawms-icon [name]="icon()" [size]="13" />{{ text() }}</span>`,
  styles: `.type { background: #fff; color: var(--lawms-navy); border: 1px solid #b8c4dd; }`,
})
export class LetterTypeChipComponent {
  readonly type = input.required<LetterType>();
  readonly direction = input.required<LetterDirection>();
  protected readonly language = inject(LanguageService);
  protected readonly icon = computed<IconName>(() => (this.direction() === 'received' ? 'download' : 'send'));
  protected readonly text = computed(() => {
    const type = this.language.t(`correspondence.type.${this.type()}`);
    return this.type() === 'internal' ? `${type} · ${this.language.t(`correspondence.direction.${this.direction()}`)}` : type;
  });
}

export const LETTER_CHIPS = [LetterStatusChipComponent, LetterTypeChipComponent] as const;
