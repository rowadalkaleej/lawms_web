import { AvatarComponent } from '../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthSession } from '../core/auth/auth.session';
import { AuthStore } from '../core/auth/auth.store';
import { LanguageService } from '../core/i18n/language.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { IconComponent } from '../core/ui/icon.component';
import { visibleNav } from './nav';

/**
 * "More" on phones, tablets and foldables (design R1): every section the user can open, in a grid,
 * with the account, language and sign-out actions that the desktop sidebar keeps in its user menu.
 */
@Component({
  selector: 'lawms-more-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    <div class="grab" aria-hidden="true"><span></span></div>
    <div class="who">
      <lawms-avatar [userId]="me()?.id" [name]="displayName()" [gender]="me()?.gender" [photoVersion]="me()?.photoVersion" [size]="44" [decorative]="true" />
      <span class="txt"><strong>{{ displayName() }}</strong><span>{{ jobTitle() }}</span></span>
      <button type="button" class="round" (click)="ref.dismiss()" [attr.aria-label]="'common.close' | t"><lawms-icon name="x" [size]="18" /></button>
    </div>
    <nav [attr.aria-label]="'nav.allSections' | t" data-testid="more-sheet">
      @for (group of nav(); track group.label) {
        <h3>{{ group.label | t }}</h3>
        <div class="grid">
          @for (item of group.items; track item.route) {
            <a class="tile" [routerLink]="item.route" routerLinkActive="on" ariaCurrentWhenActive="page" (click)="ref.dismiss()" data-testid="nav-link" [attr.data-route]="item.route">
              <span class="ic"><lawms-icon [name]="item.icon" [size]="22" /></span><span class="lb">{{ item.label | t }}</span>
            </a>
          }
        </div>
      }
    </nav>
    <div class="actions">
      <a class="act" routerLink="/profile" (click)="ref.dismiss()"><lawms-icon name="user" [size]="18" />{{ 'userMenu.account' | t }}</a>
      <button type="button" class="act" (click)="language.toggle()"><lawms-icon name="globe" [size]="18" />{{ 'app.switchLang' | t }}</button>
      <button type="button" class="act" (click)="logout()" data-testid="logout"><lawms-icon name="logout" [size]="18" />{{ 'userMenu.logout' | t }}</button>
      <button type="button" class="act" (click)="logoutEverywhere()"><lawms-icon name="logout" [size]="18" />{{ 'userMenu.logoutEverywhere' | t }}</button>
    </div>
  `,
  styles: `
    :host { display: block; padding: 0 4px 8px; }
    .grab { display: flex; justify-content: center; padding: 2px 0 10px; }
    .grab span { width: 44px; height: 5px; border-radius: 5px; background: #b8c4dd; }
    .who { display: flex; align-items: center; gap: 12px; padding: 4px 4px 8px; }
    .avatar { width: 44px; height: 44px; border-radius: 50%; background: var(--lawms-sky); color: #0e2350; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; flex: 0 0 auto; }
    .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
    .txt span { font-size: 13px; color: var(--lawms-muted); }
    .round { width: 40px; height: 40px; border: 0; border-radius: 50%; background: var(--lawms-bg); color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
    h3 { margin: 14px 4px 8px; font-size: 13px; font-weight: 500; color: var(--lawms-muted); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
    .tile { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 6px; border-radius: 16px; background: var(--lawms-bg); color: var(--lawms-ink); text-decoration: none; text-align: center; font-size: 13px; line-height: 1.25; }
    .tile .ic { width: 40px; height: 40px; border-radius: 12px; background: #fff; color: var(--lawms-navy); display: inline-flex; align-items: center; justify-content: center; }
    .tile.on { background: #fff3e8; color: var(--lawms-navy-dark); font-weight: 700; }
    .tile.on .ic { background: var(--lawms-orange); color: var(--lawms-navy-dark); }
    .actions { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--lawms-line); }
    .act { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 14px; border: 0; border-radius: 12px; background: var(--lawms-bg); color: var(--lawms-navy); font: inherit; font-size: 14px; text-decoration: none; cursor: pointer; text-align: start; }
    .tile:focus-visible, .act:focus-visible, .round:focus-visible { outline: 3px solid var(--lawms-orange); outline-offset: 2px; }
  `,
})
export class MoreSheetComponent {
  protected readonly ref = inject<MatBottomSheetRef<MoreSheetComponent>>(MatBottomSheetRef);
  private readonly store = inject(AuthStore);
  private readonly session = inject(AuthSession);
  protected readonly language = inject(LanguageService);

  protected readonly nav = computed(() => visibleNav((p) => this.store.has(p), (this.store.user()?.supervisesCount ?? 0) > 0));
  protected readonly initial = this.store.initial;
  protected readonly me = this.store.user;
  protected readonly displayName = computed(() => {
    const u = this.store.user();
    return u ? this.language.pick(`${u.firstNameAr} ${u.lastNameAr}`, `${u.firstNameEn} ${u.lastNameEn}`) : '';
  });
  protected readonly jobTitle = computed(() => {
    const u = this.store.user();
    return u ? this.language.pick(u.jobTitleAr, u.jobTitleEn) : '';
  });

  protected logout(): void {
    this.ref.dismiss();
    void this.session.logout();
  }

  protected logoutEverywhere(): void {
    this.ref.dismiss();
    void this.session.logoutEverywhere();
  }
}
