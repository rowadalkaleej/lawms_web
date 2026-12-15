import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { safeLink } from '../../../core/notifications/notification-links';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { ActionPolicy, AdminPendingAction, NonWorkingDay, PRIORITIES, Timing, WorkingDay, WorkingTime } from '../../../core/notifications/notifications.models';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate, formatDateTime, formatDuration } from '../../../core/util/format';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { AdminApi } from '../admin.api';
import { RoleListItem } from '../admin.models';
import { PolicyDialogComponent, PolicyDialogData, policyRequest } from './policy-dialog.component';

/** Time zones offered first; any IANA name the browser knows can also be typed. */
export const TIME_ZONES = ['Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Muscat', 'Africa/Cairo', 'Europe/London', 'UTC'];
/** Sunday first, like the working week in the region (System.DayOfWeek numbers). */
const DAY_ORDER = [0, 1, 2, 3, 4, 5, 6];

/**
 * Action required settings (09 §9), design A (owner's pick): the reminder policy of each priority in one table,
 * and the working week with non-working dates on the same page; then who is late now.
 */
@Component({
  selector: 'lawms-action-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, TranslatePipe, IconComponent, AvatarComponent],
  templateUrl: './action-settings.component.html',
  styleUrl: './action-settings.component.scss',
})
export class ActionSettingsComponent {
  private readonly api = inject(NotificationsApi);
  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly zones = TIME_ZONES;

  protected readonly policies = signal<ActionPolicy[]>([]);
  protected readonly working = signal<WorkingTime | null>(null);
  protected readonly week = signal<WorkingDay[]>([]);
  protected readonly zone = signal('Asia/Riyadh');
  protected readonly late = signal<AdminPendingAction[]>([]);
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly newDay = signal<NonWorkingDay>({ date: '', labelEn: '', labelAr: '' });

  protected readonly sortedPolicies = computed(() =>
    [...this.policies()].sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)),
  );
  protected readonly weekDirty = computed(() => {
    const w = this.working();
    return !!w && (w.timeZone !== this.zone() || JSON.stringify(sortWeek(w.week)) !== JSON.stringify(sortWeek(this.week())));
  });
  protected readonly weekInvalid = computed(() => this.week().some((d) => d.on && (!d.start || !d.end || d.start >= d.end)));

  constructor() {
    void this.load();
    if (this.auth.has(P.roles.read)) firstValueFrom(this.admin.roles()).then((r) => this.roles.set(r.filter((x) => x.isActive))).catch(() => undefined);
  }

  protected dayName(day: number): string {
    // 2023-01-01 was a Sunday.
    return new Intl.DateTimeFormat(this.language.lang() === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'long' }).format(new Date(Date.UTC(2023, 0, 1 + day)));
  }
  protected duration(m: number | null): string { return m === null ? '—' : formatDuration(m, this.language.lang()); }
  protected date(d: string | null): string { return formatDate(d, this.language.lang()); }
  protected roleNames(p: ActionPolicy, second = false): string[] {
    return (second ? p.secondEscalationRoles : p.escalationRoles).map((r) => this.language.pick(r.nameAr, r.nameEn));
  }
  protected person(a: AdminPendingAction): string { return this.language.pick(a.assignee.fullNameAr, a.assignee.fullNameEn); }
  protected title(a: AdminPendingAction): string { return this.language.pick(a.titleAr, a.titleEn); }
  protected link(a: AdminPendingAction): string | null { return safeLink(a.link); }
  protected openHint(): string {
    const w = this.working();
    if (!w) return '';
    if (w.isOpenNow) return this.language.t('notifications.admin.openNow');
    return w.nextOpenAtUtc
      ? this.language.t('notifications.admin.opensAt', { time: formatDateTime(w.nextOpenAtUtc, this.language.lang()) })
      : this.language.t('notifications.admin.closedNow');
  }

  protected async setEnabled(p: ActionPolicy, enabled: boolean): Promise<void> {
    await this.savePolicy(p, { enabled });
  }

  protected async setTiming(p: ActionPolicy, timing: Timing): Promise<void> {
    if (timing !== p.timing) await this.savePolicy(p, { timing });
  }

  protected async edit(p: ActionPolicy): Promise<void> {
    const ref = this.dialog.open<PolicyDialogComponent, PolicyDialogData, ActionPolicy>(PolicyDialogComponent, { data: { policy: p, roles: this.roles() }, width: '620px', maxWidth: '96vw' });
    const saved = await firstValueFrom(ref.afterClosed());
    if (saved) {
      this.replacePolicy(saved);
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 2500 });
    }
  }

  protected setDay(day: number, patch: Partial<WorkingDay>): void {
    this.week.update((w) => w.map((d) => (d.day === day ? { ...d, ...patch } : d)));
  }

  protected async saveWeek(): Promise<void> {
    if (this.weekInvalid()) return;
    await this.runWorking(() => firstValueFrom(this.api.setWorkingTime(this.zone(), this.week())));
  }

  protected undoWeek(): void {
    const w = this.working();
    if (w) this.applyWorking(w);
  }

  protected patchNewDay(patch: Partial<NonWorkingDay>): void { this.newDay.update((d) => ({ ...d, ...patch })); }
  protected newDayValid(): boolean { const d = this.newDay(); return !!d.date && !!d.labelEn.trim() && !!d.labelAr.trim(); }

  protected async addDay(): Promise<void> {
    if (!this.newDayValid()) return;
    const d = this.newDay();
    const ok = await this.runWorking(() => firstValueFrom(this.api.addNonWorkingDay({ date: d.date, labelEn: d.labelEn.trim(), labelAr: d.labelAr.trim() })));
    if (ok) this.newDay.set({ date: '', labelEn: '', labelAr: '' });
  }

  protected async removeDay(d: NonWorkingDay): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.removeNonWorkingDay(d.date));
      this.applyWorking(await firstValueFrom(this.api.workingTime()));
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected dayLabel(d: NonWorkingDay): string { return this.language.pick(d.labelAr, d.labelEn); }

  private async savePolicy(p: ActionPolicy, patch: Partial<ActionPolicy>): Promise<void> {
    this.replacePolicy({ ...p, ...patch });
    this.busy.set(true);
    try {
      this.replacePolicy(await firstValueFrom(this.api.setPolicy(p.priority, policyRequest(p, patch as never))));
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 2500 });
    } catch (e) {
      this.replacePolicy(p);
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.busy.set(false);
    }
  }

  private replacePolicy(p: ActionPolicy): void {
    this.policies.update((l) => l.map((x) => (x.priority === p.priority ? p : x)));
  }

  private async runWorking(call: () => Promise<WorkingTime>): Promise<boolean> {
    this.busy.set(true);
    try {
      this.applyWorking(await call());
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 2500 });
      return true;
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private applyWorking(w: WorkingTime): void {
    this.working.set(w);
    this.zone.set(w.timeZone);
    this.week.set(sortWeek(w.week));
  }

  private async load(): Promise<void> {
    try {
      const [p, w, a] = await Promise.all([
        firstValueFrom(this.api.policies()), firstValueFrom(this.api.workingTime()), firstValueFrom(this.api.openActions()),
      ]);
      this.policies.set(p);
      this.applyWorking(w);
      this.late.set(a);
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}

function sortWeek(w: WorkingDay[]): WorkingDay[] {
  return DAY_ORDER.map((d) => w.find((x) => x.day === d) ?? { day: d, on: false, start: '08:00', end: '16:00' });
}
