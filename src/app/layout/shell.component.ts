import { FloatingTimerComponent } from '../features/kpis/task/floating-timer.component';
import { AvatarComponent } from '../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthSession } from '../core/auth/auth.session';
import { AvailabilityDialogComponent, AvailabilityDialogData } from '../core/availability/availability-dialog.component';
import { SetAvailabilityRequest } from '../core/availability/availability.api';
import { AuthStore } from '../core/auth/auth.store';
import { LanguageService } from '../core/i18n/language.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { IconComponent } from '../core/ui/icon.component';
import { LogoComponent } from '../core/ui/logo.component';
import { MoreSheetComponent } from './more-sheet.component';
import { NAV, PHONE_TAB_COUNT, PHONE_TAB_ROUTES, RAIL_COUNT, RAIL_ROUTES, primaryItems, urlIn, visibleNav } from './nav';
import { PageCrumb } from './page-crumb';
import { SidePanelComponent } from './side-panel/side-panel.component';
import { Viewport } from './viewport';
import { NotificationBellComponent } from './notification-bell.component';
import { NotificationsStore } from '../core/notifications/notifications.store';
import { InboxCountsService } from '../features/inbox/data/inbox-counts.service';
import { NavItem } from './nav';


@Component({
  selector: 'lawms-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatMenuModule, MatButtonModule, TranslatePipe, IconComponent, LogoComponent, SidePanelComponent, AvatarComponent, NotificationBellComponent, FloatingTimerComponent],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly store = inject(AuthStore);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly language = inject(LanguageService);
  protected readonly viewport = inject(Viewport);
  private readonly sheet = inject(MatBottomSheet);
  private readonly dialog = inject(MatDialog);

  private readonly notifications = inject(NotificationsStore);
  private readonly inboxCounts = inject(InboxCountsService);
  private readonly escalatedDismissed = signal(false);
  /** Shown once per sign-in when items escalated to or about this person wait (09 §9); hidden on the notifications page. */
  protected readonly escalatedBanner = computed(() => {
    const n = this.notifications.escalated().length;
    if (!n || this.escalatedDismissed() || this.url().startsWith('/notifications')) return '';
    return this.language.t('notifications.escalatedBanner', { n });
  });
  protected readonly user = this.store.user;
  protected readonly initial = this.store.initial;
  protected readonly me = this.store.user;
  protected readonly nav = computed(() => visibleNav((p) => this.store.has(p), (this.store.user()?.supervisesCount ?? 0) > 0));
  protected readonly crumbExtra = inject(PageCrumb).extra;
  /** Count on a nav entry (07 W2); 0 hides it. */
  protected badge(item: NavItem): number { return this.inboxCounts.badge(item.badgeKey); }
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** Phone tab bar and tablet rail: the main sections; "More" holds the rest and lights up on their pages. */
  protected readonly tabItems = computed(() => primaryItems(this.nav(), PHONE_TAB_ROUTES, PHONE_TAB_COUNT));
  protected readonly tabMoreActive = computed(() => !urlIn(this.url(), this.tabItems()) && urlIn(this.url(), this.nav().flatMap((g) => g.items)));
  protected readonly railItems = computed(() => primaryItems(this.nav(), RAIL_ROUTES, RAIL_COUNT));
  protected readonly railHasMore = computed(() => this.nav().flatMap((g) => g.items).length > this.railItems().length);
  protected readonly railMoreActive = computed(() => !urlIn(this.url(), this.railItems()) && urlIn(this.url(), this.nav().flatMap((g) => g.items)));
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

  protected openMore(): void {
    this.sheet.open(MoreSheetComponent, { panelClass: 'lawms-more-sheet', autoFocus: 'first-tabbable' });
  }

  /** "I'm not available" / "I'm available" (06-frontend §3.3). */
  protected setAvailability(): void {
    const u = this.user();
    const ref = this.dialog.open<AvailabilityDialogComponent, AvailabilityDialogData, SetAvailabilityRequest>(AvailabilityDialogComponent, {
      data: { isAvailable: u?.isAvailable ?? true, availableFrom: u?.availableFrom ?? null }, width: '460px', maxWidth: '96vw',
    });
    ref.afterClosed().subscribe((r) => {
      if (r) this.store.patchUser({ isAvailable: r.isAvailable, availableFrom: r.availableFrom });
    });
  }

  protected dismissEscalated(): void {
    this.escalatedDismissed.set(true);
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
