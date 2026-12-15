import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ActionSettingsComponent } from './action-settings.component';
import { EmailDeliveriesComponent } from './email-deliveries.component';
import { TypeDefaultsComponent } from './type-defaults.component';

type Tab = 'defaults' | 'actions' | 'deliveries';

/** /admin/notifications: defaults and locks · action required (reminders + working time) · email delivery log. */
@Component({
  selector: 'lawms-notification-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTabsModule, TranslatePipe, TypeDefaultsComponent, ActionSettingsComponent, EmailDeliveriesComponent],
  template: `
    <div class="lawms-page-head"><div><h1>{{ 'notifications.admin.title' | t }}</h1><p>{{ 'notifications.admin.subtitle' | t }}</p></div></div>
    <mat-tab-group mat-stretch-tabs="false" animationDuration="0ms" [selectedIndex]="index()" (selectedIndexChange)="select($event)">
      @for (t of tabs(); track t) {
        <mat-tab [label]="'notifications.admin.tabs.' + t | t">
          <ng-template matTabContent>
            @switch (t) {
              @case ('defaults') { <lawms-notification-type-defaults [highlight]="highlight()" /> }
              @case ('actions') { <lawms-action-settings /> }
              @case ('deliveries') { <lawms-email-deliveries /> }
            }
          </ng-template>
        </mat-tab>
      }
    </mat-tab-group>
  `,
  styles: `:host { display: flex; flex-direction: column; gap: 16px; }`,
})
export class NotificationSettingsComponent {
  private readonly auth = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap.pipe(map((p) => ({ tab: p.get('tab'), type: p.get('type') }))), { initialValue: { tab: null, type: null } });

  protected readonly tabs = computed<Tab[]>(() => {
    const out: Tab[] = [];
    if (this.auth.has(P.notifications.configure)) out.push('defaults', 'actions');
    if (this.auth.has(P.notifications.viewDeliveries)) out.push('deliveries');
    return out;
  });
  protected readonly index = computed(() => Math.max(0, this.tabs().indexOf((this.params().tab as Tab) ?? 'defaults')));
  protected readonly highlight = computed(() => this.params().type);

  protected select(i: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: this.tabs()[i] }, replaceUrl: true });
  }
}
