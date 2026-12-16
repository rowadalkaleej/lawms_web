import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { RoutingPurpose, RoutingStatus } from '../data/inbox.models';

export const PURPOSE_ICON: Record<RoutingPurpose, IconName> = {
  action: 'flag', response: 'message', coordination: 'users', information: 'info', delegation: 'user', transfer: 'transfer',
};

/** Purpose of a routing (action, response, coordination, information, delegation, transfer). */
@Component({
  selector: 'lawms-rt-purpose',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `<span [class]="'wi-chip rp-' + purpose()" data-testid="rt-purpose"><lawms-icon [name]="icon[purpose()]" [size]="13" />{{ 'inbox.purpose.' + purpose() | t }}</span>`,
})
export class PurposeChipComponent {
  readonly purpose = input.required<RoutingPurpose>();
  protected readonly icon = PURPOSE_ICON;
}

/** Status of a routing. */
@Component({
  selector: 'lawms-rt-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<span [class]="'wi-chip rs-' + status()" data-testid="rt-status">{{ 'inbox.status.' + status() | t }}</span>`,
})
export class RoutingStatusChipComponent {
  readonly status = input.required<RoutingStatus>();
}

export const ROUTING_CHIPS = [PurposeChipComponent, RoutingStatusChipComponent] as const;
