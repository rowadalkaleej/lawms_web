import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { LanguageService } from '../../../core/i18n/language.service';

/** "Mine / Team" tabs at the top of the performance pages (06-frontend §2), shown to team viewers only. */
@Component({
  selector: 'lawms-performance-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  template: `
    @if (canTeam) {
      <nav class="tabs">
        <a routerLink="/performance" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }" queryParamsHandling="preserve" data-testid="perf-tab-me">{{ language.t('performance.tabMine') }}</a>
        <a routerLink="/performance/team" routerLinkActive="on" queryParamsHandling="preserve" data-testid="perf-tab-team">{{ language.t('performance.tabTeam') }}</a>
      </nav>
    }
  `,
  styles: `
    .tabs { display: flex; gap: 22px; border-bottom: 1px solid var(--lawms-line); }
    a { padding: 10px 2px; color: var(--lawms-muted); text-decoration: none; border-bottom: 3px solid transparent; }
    a.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
  `,
})
export class PerformanceTabsComponent {
  protected readonly canTeam = inject(AuthStore).has(P.performance.viewTeam);
  protected readonly language = inject(LanguageService);
}
