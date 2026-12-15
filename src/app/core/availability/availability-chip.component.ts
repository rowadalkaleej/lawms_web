import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import { formatDate } from '../util/format';

/** "Available" / "Not available until 3 Jan" chip (06-frontend §3.3). */
@Component({
  selector: 'lawms-availability-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="lawms-badge" [class.active]="available()" [class.away]="!available()" data-testid="availability-chip"><span class="dot"></span>{{ label() }}</span>`,
  styles: `:host { display: inline-flex; }`,
})
export class AvailabilityChipComponent {
  readonly available = input(true);
  readonly availableFrom = input<string | null | undefined>(null);
  private readonly language = inject(LanguageService);

  protected readonly label = computed(() => {
    if (this.available()) return this.language.t('availability.available');
    const from = this.availableFrom();
    return from
      ? this.language.t('availability.awayUntil', { date: formatDate(`${from}T00:00:00`, this.language.lang()) })
      : this.language.t('availability.away');
  });
}
