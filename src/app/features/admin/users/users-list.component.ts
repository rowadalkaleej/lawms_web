import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDateTime } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AdminApi } from '../admin.api';
import { JobTitleListItem, PagedResult, RoleListItem, UserListItem } from '../admin.models';
import { AvailabilityChipComponent } from '../../../core/availability/availability-chip.component';
import { swatch } from '../shared/role-colors';
import { TempPasswordDialogComponent } from '../shared/temp-password-dialog.component';
import { UserDetailComponent } from './user-detail.component';
import { UserFormDialogComponent, UserFormData, UserFormResult } from './user-form-dialog.component';

type StatusFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'lawms-users-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarComponent, FormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatSelectModule, MatPaginatorModule, TranslatePipe, IconComponent, HasPermissionDirective, AvailabilityChipComponent],
  templateUrl: './users-list.component.html',
  styleUrl: './users-list.component.scss',
})
export class UsersListComponent {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;

  protected readonly search = signal('');
  protected readonly status = signal<StatusFilter>('all');
  protected readonly roleId = signal<string>('');
  protected readonly jobTitleId = signal<string>('');
  protected readonly availability = signal<'' | 'available' | 'away'>('');
  protected readonly titles = signal<JobTitleListItem[]>([]);
  protected readonly page = signal(1);
  protected readonly pageSize = signal(20);
  protected readonly result = signal<PagedResult<UserListItem> | null>(null);
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly counts = signal<{ total: number; active: number; inactive: number } | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
    void this.load();
    void this.loadCounts();
    if (this.store.has(P.roles.read)) {
      firstValueFrom(this.api.roles()).then((r) => this.roles.set(r)).catch(() => undefined);
    }
    firstValueFrom(this.api.jobTitles(this.store.has(P.jobTitles.read))).then((t) => this.titles.set(t)).catch(() => undefined);
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.page.set(1); void this.load(); }, 300);
  }

  protected setStatus(value: StatusFilter): void {
    this.status.set(value);
    this.page.set(1);
    void this.load();
  }

  protected setRole(value: string): void {
    this.roleId.set(value);
    this.page.set(1);
    void this.load();
  }

  protected setJobTitle(value: string): void {
    this.jobTitleId.set(value);
    this.page.set(1);
    void this.load();
  }

  protected setAvailability(value: '' | 'available' | 'away'): void {
    this.availability.set(value);
    this.page.set(1);
    void this.load();
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.pageSize.set(e.pageSize);
    void this.load();
  }

  protected name(u: UserListItem): string { return this.language.pick(u.fullNameAr, u.fullNameEn); }
  protected title(u: UserListItem): string { return this.language.pick(u.jobTitleAr, u.jobTitleEn); }
  protected roleName(r: { nameAr: string; nameEn: string }): string { return this.language.pick(r.nameAr, r.nameEn); }
  protected avatar(u: UserListItem) { return swatch(u.id); }
  protected initial(u: UserListItem): string { return this.name(u).slice(0, 1); }
  protected last(u: UserListItem): string { return u.lastLoginAt ? formatDateTime(u.lastLoginAt, this.language.lang()) : this.language.t('common.never'); }
  protected statusKey(u: UserListItem): 'active' | 'inactive' | 'locked' { return !u.isActive ? 'inactive' : u.isLockedOut ? 'locked' : 'active'; }

  protected async create(): Promise<void> {
    const data: UserFormData = {
      roles: this.roles(), canAssignRoles: this.store.has(P.roles.assignToUser),
      canChangeTitle: this.store.hasAll([P.roles.assignToUser, P.roles.removeFromUser]),
    };
    const ref = this.dialog.open<UserFormDialogComponent, UserFormData, UserFormResult>(UserFormDialogComponent, { data, width: '680px', maxWidth: '96vw' });
    const result = await firstValueFrom(ref.afterClosed());
    if (!result || !('created' in result)) return;
    if (result.created.temporaryPassword) {
      await firstValueFrom(this.dialog.open(TempPasswordDialogComponent, { data: { password: result.created.temporaryPassword }, width: '520px' }).afterClosed());
    }
    const snack = this.snack.open(this.language.t('users.created', { name: result.name }), this.language.t('users.open'), { duration: 6000 });
    snack.onAction().subscribe(() => this.open(result.created.id));
    void this.load();
    void this.loadCounts();
  }

  /**
   * A plain click opens the user in the side panel; ctrl/cmd/shift/middle click keep the link's normal behaviour
   * (a plain href, not routerLink, which would navigate on every click).
   */
  protected openFromLink(e: MouseEvent, id: string): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(id);
  }

  protected open(id: string): void {
    this.panel.open({
      component: UserDetailComponent,
      inputs: { id, inPanel: true },
      title: 'users.detail.panelTitle',
      fullPageUrl: ['/admin/users', id],
      onClose: () => { void this.load(); void this.loadCounts(); },
    });
  }

  private async load(): Promise<void> {
    const id = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    const status = this.status();
    try {
      const r = await firstValueFrom(this.api.users({
        page: this.page(), pageSize: this.pageSize(), search: this.search().trim() || undefined,
        roleId: this.roleId() || undefined, isActive: status === 'all' ? undefined : status === 'active',
        jobTitleId: this.jobTitleId() || undefined,
        isAvailable: this.availability() === '' ? undefined : this.availability() === 'available',
      }));
      if (id === this.requestId) this.result.set(r);
    } catch (e) {
      if (id === this.requestId) this.error.set(errorMessage(this.language, e));
    } finally {
      if (id === this.requestId) this.loading.set(false);
    }
  }

  private async loadCounts(): Promise<void> {
    try {
      const [all, active] = await Promise.all([
        firstValueFrom(this.api.users({ page: 1, pageSize: 1 })),
        firstValueFrom(this.api.users({ page: 1, pageSize: 1, isActive: true })),
      ]);
      this.counts.set({ total: all.totalCount, active: active.totalCount, inactive: all.totalCount - active.totalCount });
    } catch {
      this.counts.set(null);
    }
  }
}
