import { NotificationPreferencesComponent } from '../../notifications/preferences/notification-preferences.component';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { BrandPatternComponent } from '../../../core/ui/brand-pattern.component';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate, formatDateTime } from '../../../core/util/format';
import { PageCrumb } from '../../../layout/page-crumb';
import { AdminApi } from '../admin.api';
import { EffectivePermissions, PermissionGroup, PermissionOverride, RoleListItem, UserDetail, UserRoleItem } from '../admin.models';
import { AvailabilityChipComponent } from '../../../core/availability/availability-chip.component';
import { AvailabilityDialogComponent, AvailabilityDialogData } from '../../../core/availability/availability-dialog.component';
import { ConfirmData, ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { swatch } from '../shared/role-colors';
import { TempPasswordDialogComponent } from '../shared/temp-password-dialog.component';
import { OverrideDialogComponent, OverrideDialogData } from './override-dialog.component';
import { UserFormData, UserFormDialogComponent, UserFormResult } from './user-form-dialog.component';

interface PermissionRow { key: string; label: string; effective: boolean; roles: string[]; grant: boolean; deny: boolean; }

@Component({
  selector: 'lawms-user-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarComponent, RouterLink, MatButtonModule, MatCheckboxModule, MatTabsModule, MatTooltipModule, TranslatePipe, IconComponent, BrandPatternComponent, HasPermissionDirective, AvailabilityChipComponent, NotificationPreferencesComponent],
  templateUrl: './user-detail.component.html',
  styleUrl: './user-detail.component.scss',
})
export class UserDetailComponent {
  /** Route param, bound by withComponentInputBinding. */
  readonly id = input.required<string>();
  /** True when shown in the side panel: no back link, no breadcrumb, a tighter layout. */
  readonly inPanel = input(false);

  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;

  protected readonly user = signal<UserDetail | null>(null);
  protected readonly error = signal('');
  protected readonly roles = signal<RoleListItem[]>([]);
  /** Direct roles (editable); the job title's roles are shown locked (06-frontend §3.1). */
  protected readonly selectedRoles = signal<Set<string>>(new Set());
  protected readonly userRoles = signal<UserRoleItem[]>([]);
  protected readonly titleRoles = computed(() => new Set(this.userRoles().filter((r) => r.source === 'job_title').map((r) => r.id)));
  protected readonly directRoles = computed(() => new Set(this.userRoles().filter((r) => r.source === 'direct').map((r) => r.id)));
  protected readonly savingRoles = signal(false);
  protected readonly catalog = signal<PermissionGroup[]>([]);
  protected readonly effective = signal<EffectivePermissions | null>(null);
  protected readonly overrides = signal<PermissionOverride[]>([]);
  protected readonly busy = signal(false);

  protected readonly isSelf = computed(() => this.store.user()?.id === this.id());
  protected readonly canEditRoles = computed(() => this.store.hasAll([P.roles.assignToUser, P.roles.removeFromUser]) && !this.isSelf());
  protected readonly canSeePermissions = computed(() => this.store.has(P.permissions.read));
  protected readonly canManageNotifications = computed(() => this.store.has(P.notifications.manageUserPreferences) && !this.isSelf());
  protected readonly canSetAvailability = computed(() => this.store.has(P.availability.manage) && !this.isSelf() && !!this.user()?.isActive);
  /** Roles shown in the editor: all active roles, plus any role the person holds that is not in that list. */
  protected readonly assigned = computed(() => new Set(this.userRoles().map((r) => r.id)));
  protected readonly rolesChanged = computed(() => {
    const now = this.selectedRoles();
    const was = this.directRoles();
    return now.size !== was.size || [...now].some((id) => !was.has(id));
  });
  protected readonly labels = computed(() => {
    const map = new Map<string, string>();
    for (const g of this.catalog()) for (const p of g.permissions) map.set(p.key, this.language.pick(p.nameAr, p.nameEn));
    return map;
  });
  protected readonly roleLabels = computed(() => {
    const map = new Map<string, string>();
    for (const r of this.roles()) map.set(r.name, this.language.pick(r.nameAr, r.nameEn));
    return map;
  });
  protected readonly rows = computed<PermissionRow[]>(() => {
    const eff = this.effective();
    if (!eff) return [];
    const on = new Set(eff.permissions);
    return eff.sources.map((s) => ({
      key: s.permission,
      label: this.labels().get(s.permission) ?? s.permission,
      effective: on.has(s.permission),
      roles: s.via.filter((v) => v.startsWith('role:')).map((v) => this.roleLabels().get(v.slice(5)) ?? v.slice(5)),
      grant: s.via.includes('grant'),
      deny: s.via.includes('deny'),
    }));
  });
  protected readonly overrideFor = computed(() => new Map(this.overrides().map((o) => [o.permission, o])));

  constructor() {
    queueMicrotask(() => void this.loadAll());
    // As a full page, the breadcrumb ends with the user's name.
    const crumb = inject(PageCrumb);
    effect(() => {
      if (!this.inPanel()) crumb.extra.set(this.name());
    });
  }

  protected name(): string {
    const u = this.user();
    return u ? this.language.pick(u.fullNameAr, u.fullNameEn) : '';
  }
  protected title(): string {
    const u = this.user();
    return u ? this.language.pick(u.jobTitleAr, u.jobTitleEn) : '';
  }
  protected avatar() { return swatch(this.id()); }
  protected statusKey(): 'active' | 'inactive' | 'locked' {
    const u = this.user();
    return !u?.isActive ? 'inactive' : u.isLockedOut ? 'locked' : 'active';
  }
  protected date(v: string | null): string { return formatDate(v, this.language.lang()); }
  protected dateTime(v: string | null): string { return formatDateTime(v, this.language.lang()); }
  protected roleName(r: { nameAr: string; nameEn: string }): string { return this.language.pick(r.nameAr, r.nameEn); }

  protected fromTitle(id: string): boolean { return this.titleRoles().has(id) && !this.selectedRoles().has(id); }

  protected async setAvailability(): Promise<void> {
    const u = this.user();
    if (!u) return;
    const ref = this.dialog.open<AvailabilityDialogComponent, AvailabilityDialogData>(AvailabilityDialogComponent, {
      data: { userId: u.id, name: this.name(), isAvailable: u.isAvailable ?? true, availableFrom: u.availableFrom ?? null }, width: '460px', maxWidth: '96vw',
    });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.loadUser();
    }
  }

  protected toggleRole(id: string, on: boolean): void {
    const next = new Set(this.selectedRoles());
    if (on) next.add(id); else next.delete(id);
    this.selectedRoles.set(next);
  }

  protected async saveRoles(): Promise<void> {
    this.savingRoles.set(true);
    try {
      await firstValueFrom(this.api.setUserRoles(this.id(), [...this.selectedRoles()]));
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.loadAll();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.savingRoles.set(false);
    }
  }

  protected async edit(): Promise<void> {
    const u = this.user();
    if (!u) return;
    const ref = this.dialog.open<UserFormDialogComponent, UserFormData, UserFormResult>(UserFormDialogComponent, {
      data: { user: u, roles: [], canAssignRoles: false, canChangeTitle: this.store.hasAll([P.roles.assignToUser, P.roles.removeFromUser]), isSelf: this.isSelf() }, width: '680px', maxWidth: '96vw',
    });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await Promise.all([this.loadUser(), this.loadPermissions()]);
    }
  }

  protected async setActive(active: boolean): Promise<void> {
    if (!active && !(await this.confirm({ title: this.language.t('users.detail.deactivate'), body: this.language.t('users.detail.deactivateConfirm'), confirm: this.language.t('users.detail.deactivate'), danger: true }))) return;
    await this.run(() => this.api.setActive(this.id(), active));
  }

  protected async unlock(): Promise<void> {
    await this.run(() => this.api.unlock(this.id()));
  }

  protected async resetPassword(): Promise<void> {
    if (!(await this.confirm({ title: this.language.t('users.detail.resetPassword'), body: this.language.t('users.detail.resetConfirm'), confirm: this.language.t('users.detail.resetPassword') }))) return;
    this.busy.set(true);
    try {
      const r = await firstValueFrom(this.api.resetPassword(this.id()));
      if (r.temporaryPassword) {
        await firstValueFrom(this.dialog.open(TempPasswordDialogComponent, { data: { password: r.temporaryPassword }, width: '520px' }).afterClosed());
      }
      await this.loadUser();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async addOverride(grant: boolean, permission?: string): Promise<void> {
    const ref = this.dialog.open<OverrideDialogComponent, OverrideDialogData, boolean>(OverrideDialogComponent, {
      data: { userId: this.id(), grant, catalog: this.catalog().map((g) => ({ ...g, permissions: g.permissions.filter((p) => !p.isProtected) })).filter((g) => g.permissions.length), permission }, width: '560px', maxWidth: '96vw',
    });
    if (await firstValueFrom(ref.afterClosed())) await this.loadPermissions();
  }

  protected async removeOverride(o: PermissionOverride): Promise<void> {
    try {
      await firstValueFrom(this.api.revokeOverride(this.id(), o.id));
      await this.loadPermissions();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected grantedBy(o: PermissionOverride): string {
    return this.language.pick(o.grantedBy.fullNameAr, o.grantedBy.fullNameEn);
  }

  private async run(action: () => ReturnType<AdminApi['unlock']>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(action());
      await this.loadUser();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async confirm(data: ConfirmData): Promise<boolean> {
    return !!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '460px' }).afterClosed()));
  }

  private async loadAll(): Promise<void> {
    await Promise.all([
      this.loadUser(),
      this.store.has(P.roles.read) ? firstValueFrom(this.api.roles()).then((r) => this.roles.set(r)).catch(() => undefined) : Promise.resolve(),
      this.canSeePermissions() && !this.catalog().length ? firstValueFrom(this.api.catalog()).then((c) => this.catalog.set(c)).catch(() => undefined) : Promise.resolve(),
      this.loadPermissions(),
    ]);
  }

  private async loadUser(): Promise<void> {
    try {
      const [u, roles] = await Promise.all([
        firstValueFrom(this.api.user(this.id())),
        firstValueFrom(this.api.userRoles(this.id())).catch(() => null),
      ]);
      this.user.set(u);
      // Without the sources (older API), treat every role as direct.
      this.userRoles.set(roles ?? u.roles.map((r) => ({ ...r, source: 'direct' as const })));
      this.selectedRoles.set(new Set(this.directRoles()));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }

  private async loadPermissions(): Promise<void> {
    if (!this.canSeePermissions()) return;
    try {
      const [eff, ovr] = await Promise.all([firstValueFrom(this.api.effective(this.id())), firstValueFrom(this.api.overrides(this.id()))]);
      this.effective.set(eff);
      this.overrides.set(ovr);
    } catch {
      /* the page still works without this panel */
    }
  }
}
