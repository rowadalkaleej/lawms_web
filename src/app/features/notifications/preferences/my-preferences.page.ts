import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NotificationPreferencesComponent } from './notification-preferences.component';

/** /notifications/preferences: my own preferences as a page. */
@Component({
  selector: 'lawms-my-notification-preferences',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NotificationPreferencesComponent],
  template: `<lawms-notification-preferences [standalone]="true" />`,
})
export class MyPreferencesPage {}
