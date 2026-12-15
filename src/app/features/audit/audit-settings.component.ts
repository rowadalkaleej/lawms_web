import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { P } from '../../core/auth/permissions';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { AdminApi } from '../admin/admin.api';
import { RoleListItem } from '../admin/admin.models';
import { ConfirmData, ConfirmDialogComponent } from '../admin/shared/confirm-dialog.component';
import { AuditApi } from './audit.api';
import { AUDIT_MODULES, AuditEventSetting, AuditRetention, AuditSettings, AuditSupervision } from './audit.models';
import { RecipientsDialogComponent, RecipientsDialogData } from './recipients-dialog.component';
import { SupervisionDialogComponent, SupervisionDialogData } from './supervision-dialog.component';

interface EventGroup { module: string; events: AuditEventSetting[]; }
interface RetentionDraft { days: number | null; forever: boolean; }

/** Audit settings (06-frontend §3.6): Events · Alerts · Retention · Supervisors. */
@Component({
  selector: 'lawms-audit-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatSlideToggleModule, MatTabsModule, MatTooltipModule, TranslatePipe, IconComponent, AvatarComponent],
  templateUrl: './audit-settings.component.html',
  styleUrl: './audit-settings.component.scss',
})
export class AuditSettingsComponent {
  private readonly api = inject(AuditApi);
  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly language = inject(LanguageService);

  protected readonly settings = signal<AuditSettings | null>(null);
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly error = signal('');
  protected readonly pending = signal<ReadonlySet<string>>(new Set());
  protected readonly retention = signal<Record<string, RetentionDraft>>({});
  protected readonly testing = signal(false);

  protected readonly groups = computed<EventGroup[]>(() => {
    const events = this.settings()?.events ?? [];
    return AUDIT_MODULES.map((m) => ({ module: m, events: events.filter((e) => e.module === m) })).filter((g) => g.events.length);
  });
  protected readonly canSeeLog = computed(() => this.store.has(P.audit.read));

  constructor() {
    queueMicrotask(() => void this.load());
    if (this.store.has(P.roles.read)) firstValueFrom(this.admin.roles()).then((r) => this.roles.set(r.filter((x) => x.isActive))).catch(() => undefined);
  }

  protected label(x: { labelAr: string; labelEn: string }): string { return this.language.pick(x.labelAr, x.labelEn); }
  protected moduleLabel(m: string): string { return this.language.t(`audit.modules.${m}`); }
  protected name(x: { nameAr?: string; nameEn?: string; fullNameAr?: string; fullNameEn?: string }): string {
    return this.language.pick(x.fullNameAr ?? x.nameAr, x.fullNameEn ?? x.nameEn);
  }
  protected isPending(key: string): boolean { return this.pending().has(key); }

  /** Security events are always recorded; the switch is shown locked (API Audit.EventLocked). */
  protected async toggle(e: AuditEventSetting, on: boolean): Promise<void> {
    if (e.isSecurity) return;
    this.mark(e.action, true);
    this.patchEvent(e.action, { isEnabled: on });
    try {
      await firstValueFrom(this.api.setEnabled(e.action, on));
    } catch (err) {
      this.patchEvent(e.action, { isEnabled: !on });
      this.snack.open(errorMessage(this.language, err), undefined, { duration: 6000 });
    } finally {
      this.mark(e.action, false);
    }
  }

  protected async editRecipients(e: AuditEventSetting): Promise<void> {
    const ref = this.dialog.open<RecipientsDialogComponent, RecipientsDialogData, boolean>(RecipientsDialogComponent, {
      data: { event: e, roles: this.roles() }, width: '600px', maxWidth: '96vw',
    });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.load();
    }
  }

  protected hasRecipients(e: AuditEventSetting): boolean {
    return e.recipients.roles.length > 0 || e.recipients.users.length > 0 || e.recipients.actorSupervisors;
  }

  protected async testAlert(): Promise<void> {
    this.testing.set(true);
    try {
      await firstValueFrom(this.api.testAlert());
      this.snack.open(this.language.t('audit.settings.testSent'), undefined, { duration: 4000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.testing.set(false);
    }
  }

  protected draft(r: AuditRetention): RetentionDraft { return this.retention()[r.module] ?? { days: r.retentionDays, forever: r.retentionDays === null }; }
  protected setDraft(r: AuditRetention, patch: Partial<RetentionDraft>): void {
    this.retention.update((d) => ({ ...d, [r.module]: { ...this.draft(r), ...patch } }));
  }
  protected retentionInvalid(r: AuditRetention): boolean {
    const d = this.draft(r);
    return !d.forever && (d.days === null || !Number.isInteger(d.days) || d.days < r.minimumDays || d.days > 36500);
  }
  protected retentionChanged(r: AuditRetention): boolean {
    const d = this.draft(r);
    return (d.forever ? null : d.days) !== r.retentionDays;
  }

  /** Shortening asks first: rows older than the new limit are deleted in tonight's run. */
  protected async saveRetention(r: AuditRetention): Promise<void> {
    if (this.retentionInvalid(r)) return;
    const d = this.draft(r);
    const days = d.forever ? null : d.days;
    const shorter = days !== null && (r.retentionDays === null || days < r.retentionDays);
    if (shorter) {
      const ok = await this.confirm({
        title: this.language.t('audit.settings.shortenTitle'),
        body: this.language.t('audit.settings.shortenBody', { days: days!, module: this.label(r) }),
        confirm: this.language.t('common.save'), danger: true,
      });
      if (!ok) return;
    }
    this.mark(`ret:${r.module}`, true);
    try {
      await firstValueFrom(this.api.setRetention(r.module, days));
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      this.retention.update((x) => { const n = { ...x }; delete n[r.module]; return n; });
      await this.load();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.mark(`ret:${r.module}`, false);
    }
  }

  protected async editSupervision(s?: AuditSupervision): Promise<void> {
    const ref = this.dialog.open<SupervisionDialogComponent, SupervisionDialogData, boolean>(SupervisionDialogComponent, {
      data: { supervision: s }, width: '600px', maxWidth: '96vw',
    });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.load();
    }
  }

  protected async removeSupervision(s: AuditSupervision): Promise<void> {
    const ok = await this.confirm({
      title: this.language.t('audit.settings.removeSupervisor'),
      body: this.language.t('audit.settings.removeSupervisorBody', { name: this.name(s.supervisor) }),
      confirm: this.language.t('audit.settings.removeSupervisor'), danger: true,
    });
    if (!ok) return;
    try {
      await firstValueFrom(this.api.setSupervision(s.supervisor.id, []));
      await this.load();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  private patchEvent(action: string, patch: Partial<AuditEventSetting>): void {
    this.settings.update((s) => (s ? { ...s, events: s.events.map((e) => (e.action === action ? { ...e, ...patch } : e)) } : s));
  }

  private mark(key: string, on: boolean): void {
    const next = new Set(this.pending());
    if (on) next.add(key); else next.delete(key);
    this.pending.set(next);
  }

  private async confirm(data: ConfirmData): Promise<boolean> {
    return !!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()));
  }

  private async load(): Promise<void> {
    try {
      this.settings.set(await firstValueFrom(this.api.settings()));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
