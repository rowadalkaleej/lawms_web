import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { PageCrumb } from '../../../layout/page-crumb';
import { AdminApi } from '../admin.api';
import { JobTitleDetail, JobTitleSyncResult, RoleListItem, UserReference } from '../admin.models';
import { ConfirmData, ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { JobTitleFormData, JobTitleFormDialogComponent } from './job-title-form-dialog.component';
import { RoleChangePreviewComponent } from './role-change-preview.component';

type RolesStep = 'view' | 'edit' | 'preview';

/** Job title: names, roles editor with preview, holders, activate / deactivate (06-frontend §3.2). Side panel and full page. */
@Component({
  selector: 'lawms-job-title-detail',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AvatarComponent, MatButtonModule, MatCheckboxModule, TranslatePipe, IconComponent, RoleChangePreviewComponent],
  templateUrl: './job-title-detail.component.html',
  styleUrl: './job-title-detail.component.scss',
})
export class JobTitleDetailComponent {
  readonly id = input.required<string>();
  readonly inPanel = input(false);

  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;

  protected readonly title = signal<JobTitleDetail | null>(null);
  protected readonly holders = signal<UserReference[]>([]);
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly step = signal<RolesStep>('view');
  protected readonly picked = signal<Set<string>>(new Set());
  protected readonly preview = signal<JobTitleSyncResult | null>(null);

  protected readonly canManage = computed(() => this.store.has(P.jobTitles.manage));
  protected readonly canEditRoles = computed(() => this.store.hasAll([P.jobTitles.manage, P.roles.assignToUser, P.roles.removeFromUser]));
  protected readonly canSeeHolders = computed(() => this.store.has(P.users.read));
  protected readonly canOpenUsers = computed(() => this.store.has(P.users.read));
  protected readonly pickChanged = computed(() => {
    const was = new Set((this.title()?.roles ?? []).map((r) => r.id));
    const now = this.picked();
    return was.size !== now.size || [...now].some((id) => !was.has(id));
  });

  constructor() {
    queueMicrotask(() => void this.load());
    const crumb = inject(PageCrumb);
    effect(() => {
      if (!this.inPanel()) crumb.extra.set(this.name());
    });
  }

  protected name(): string {
    const t = this.title();
    return t ? this.language.pick(t.nameAr, t.nameEn) : '';
  }
  protected label(x: { nameAr?: string; nameEn?: string; fullNameAr?: string; fullNameEn?: string }): string {
    return this.language.pick(x.fullNameAr ?? x.nameAr, x.fullNameEn ?? x.nameEn);
  }
  protected description(): string {
    const t = this.title();
    return t ? this.language.pick(t.descriptionAr, t.descriptionEn) : '';
  }

  protected async edit(): Promise<void> {
    const t = this.title();
    if (!t) return;
    const ref = this.dialog.open<JobTitleFormDialogComponent, JobTitleFormData, string>(JobTitleFormDialogComponent, { data: { title: t }, width: '640px', maxWidth: '96vw' });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.load();
    }
  }

  protected startRoles(): void {
    this.picked.set(new Set((this.title()?.roles ?? []).map((r) => r.id)));
    this.preview.set(null);
    this.step.set('edit');
    if (!this.roles().length) firstValueFrom(this.api.roles()).then((r) => this.roles.set(r)).catch(() => undefined);
  }

  protected toggle(id: string, on: boolean): void {
    const next = new Set(this.picked());
    if (on) next.add(id); else next.delete(id);
    this.picked.set(next);
  }

  protected cancelRoles(): void {
    this.step.set('view');
    this.preview.set(null);
  }

  /** Step 2: who would gain / lose which role; nothing is saved yet. */
  protected async showPreview(): Promise<void> {
    this.busy.set(true);
    try {
      this.preview.set(await firstValueFrom(this.api.previewJobTitleRoles(this.id(), [...this.picked()])));
      this.step.set('preview');
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async confirmRoles(): Promise<void> {
    this.busy.set(true);
    try {
      const r = await firstValueFrom(this.api.setJobTitleRoles(this.id(), [...this.picked()]));
      const n = r.affected.filter((c) => c.added.length || c.removed.length).length;
      this.snack.open(this.language.t('jobTitles.detail.rolesSaved', { n }), undefined, { duration: 4000 });
      this.step.set('view');
      this.preview.set(null);
      await this.load();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async setActive(active: boolean): Promise<void> {
    if (!active) {
      const ok = await this.confirm({
        title: this.language.t('jobTitles.detail.deactivate'), body: this.language.t('jobTitles.detail.deactivateConfirm'),
        confirm: this.language.t('jobTitles.detail.deactivate'), danger: true,
      });
      if (!ok) return;
    }
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.setJobTitleActive(this.id(), active));
      await this.load();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async confirm(data: ConfirmData): Promise<boolean> {
    return !!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '460px' }).afterClosed()));
  }

  private async load(): Promise<void> {
    try {
      this.title.set(await firstValueFrom(this.api.jobTitle(this.id())));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
      return;
    }
    if (this.canSeeHolders()) {
      firstValueFrom(this.api.jobTitleHolders(this.id())).then((h) => this.holders.set(h)).catch(() => this.holders.set([]));
    }
  }
}
