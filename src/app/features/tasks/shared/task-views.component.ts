import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';

/** List / Board / Calendar switch (design rows 1–2, 8; on phones a segmented control, row 12 A). */
@Component({
  selector: 'lawms-task-views',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent],
  template: `
    <nav class="views" [class.seg]="segmented()" [attr.aria-label]="'tasks.views.label' | t">
      @for (v of VIEWS; track v.key) {
        <a [routerLink]="v.link" [class.on]="active() === v.key" [attr.aria-current]="active() === v.key ? 'page' : null" [attr.data-testid]="'view-' + v.key">
          @if (!segmented()) { <lawms-icon [name]="v.icon" [size]="16" /> }{{ 'tasks.views.' + v.key | t }}</a>
      }
    </nav>
  `,
  styles: `
    .views { display: inline-flex; border: 1px solid #b8c4dd; border-radius: 12px; overflow: hidden; background: #fff; }
    .views a { height: 40px; padding: 0 14px; display: inline-flex; align-items: center; gap: 6px; font-size: 14px; color: var(--lawms-navy); text-decoration: none; }
    .views a.on { background: var(--lawms-navy); color: #fff; }
    .views.seg { display: flex; border: 0; background: var(--lawms-tint); padding: 4px; border-radius: 12px; }
    .views.seg a { flex: 1; justify-content: center; height: 34px; border-radius: 10px; color: var(--lawms-muted); }
    .views.seg a.on { background: #fff; color: var(--lawms-navy); font-weight: 700; box-shadow: var(--lawms-shadow); }
  `,
})
export class TaskViewsComponent {
  readonly active = input.required<'list' | 'board' | 'calendar'>();
  readonly segmented = input(false);
  protected readonly VIEWS = [
    { key: 'list', link: '/tasks', icon: 'checks' },
    { key: 'board', link: '/tasks/board', icon: 'board' },
    { key: 'calendar', link: '/calendar', icon: 'calendar' },
  ] as const;
}
