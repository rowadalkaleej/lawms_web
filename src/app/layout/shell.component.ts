import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthSession } from '../core/auth/auth.session';
import { AuthStore } from '../core/auth/auth.store';
import { LanguageService } from '../core/i18n/language.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { IconComponent } from '../core/ui/icon.component';
import { LogoComponent } from '../core/ui/logo.component';
import { NAV, visibleNav } from './nav';
import { PageCrumb } from './page-crumb';
import { SidePanelComponent } from './side-panel/side-panel.component';

@Component({
  selector: 'lawms-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatMenuModule, MatButtonModule, TranslatePipe, IconComponent, LogoComponent, SidePanelComponent],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly store = inject(AuthStore);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly language = inject(LanguageService);

  protected readonly user = this.store.user;
  protected readonly initial = this.store.initial;
  protected readonly nav = computed(() => visibleNav((p) => this.store.has(p)));
  protected readonly crumbExtra = inject(PageCrumb).extra;
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  protected readonly displayName = computed(() => {
    const u = this.user();
    return u ? this.language.pick(`${u.firstNameAr} ${u.lastNameAr}`, `${u.firstNameEn} ${u.lastNameEn}`) : '';
  });
  protected readonly jobTitle = computed(() => {
    const u = this.user();
    return u ? this.language.pick(u.jobTitleAr, u.jobTitleEn) : '';
  });
  protected readonly crumb = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.deepestTitle()),
    ),
    { initialValue: this.deepestTitle() },
  );
  /** The menu group of the current page, shown before the title in the breadcrumb. */
  protected readonly section = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.sectionOf(this.router.url)),
    ),
    { initialValue: this.sectionOf(this.router.url) },
  );

  /** The menu entry of the current page, linked from the breadcrumb when a page adds its own last crumb. */
  protected readonly sectionRoute = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.itemOf(this.router.url)),
    ),
    { initialValue: this.itemOf(this.router.url) },
  );

  constructor() {
    const pageCrumb = inject(PageCrumb);
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) pageCrumb.extra.set('');
      // The page scrolls inside the content area, not the window, so reset it on each new page.
      if (e instanceof NavigationEnd) this.scroll().nativeElement.scrollTop = 0;
    });
  }

  protected logout(): void {
    void this.session.logout();
  }

  protected logoutEverywhere(): void {
    void this.session.logoutEverywhere();
  }

  private itemOf(url: string): string {
    const path = url.split(/[?#]/)[0];
    return NAV.flatMap((g) => g.items).find((i) => path === i.route || path.startsWith(i.route + '/'))?.route ?? '/';
  }

  private sectionOf(url: string): string {
    const path = url.split(/[?#]/)[0];
    return NAV.find((g) => g.items.some((i) => path === i.route || path.startsWith(i.route + '/')))?.label ?? '';
  }

  private deepestTitle(): string {
    let r = this.route.snapshot;
    let title = '';
    while (r) {
      if (r.data?.['title']) title = r.data['title'] as string;
      r = r.firstChild!;
    }
    return title;
  }
}
