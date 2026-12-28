import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { RoleSummary } from '../../../core/auth/auth.models';
import { AuthStore } from '../../../core/auth/auth.store';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { AdminApi } from '../admin.api';
import { PermissionMatrix, RoleListItem } from '../admin.models';
import { ConfirmDialogComponent, ConfirmData } from '../shared/confirm-dialog.component';
import { swatchAt } from '../shared/role-colors';
import { RoleFormData, RoleFormDialogComponent } from './role-form-dialog.component';

interface MatrixRow { key: string; label: string; locked: boolean; }
interface MatrixGroup { group: string; label: string; rows: MatrixRow[]; }

@Component({
  selector: 'lawms-roles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatTabsModule, MatTooltipModule, TranslatePipe, IconComponent, HasPermissionDirective],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;

  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly error = signal('');
  protected readonly matrix = signal<PermissionMatrix | null>(null);
  /** roleId → granted permission keys; updated optimistically and rolled back on failure. */
  protected readonly grants = signal<Record<string, ReadonlySet<string>>>({});
  protected readonly pending = signal<ReadonlySet<string>>(new Set());
  protected readonly query = signal('');

  protected readonly canSeeMatrix = computed(() => this.store.has(P.permissions.read));
  protected readonly canGrant = computed(() => this.store.has(P.permissions.assignToRole));
  protected readonly canRemove = computed(() => this.store.has(P.permissions.removeFromRole));
  protected readonly readOnly = computed(() => !this.canGrant() && !this.canRemove());

  protected readonly columns = computed(() => (this.matrix()?.roles ?? []).map((r, i) => ({ ...r, color: swatchAt(i) })));
  protected readonly groups = computed<MatrixGroup[]>(() => {
    const q = this.query().trim().toLowerCase();
    const out: MatrixGroup[] = [];
    for (const g of this.matrix()?.groups ?? []) {
      const rows = g.permissions
        .map((p) => ({ key: p.key, label: this.language.pick(p.nameAr, p.nameEn), en: p.nameEn, ar: p.nameAr, locked: !!p.isProtected }))
        .filter((p) => !q || p.key.includes(q) || p.en.toLowerCase().includes(q) || p.ar.includes(q))
        .map(({ key, label, locked }) => ({ key, label, locked }));
      if (rows.length) out.push({ group: g.group, label: this.language.pick(g.nameAr, g.nameEn), rows });
    }
    return out;
  });

  constructor() {
    queueMicrotask(() => void this.load());
  }

  protected name(r: { nameAr: string; nameEn: string }): string { return this.language.pick(r.nameAr, r.nameEn); }
  protected description(r: RoleListItem): string { return this.language.pick(r.descriptionAr ?? '', r.descriptionEn ?? ''); }
  protected color(i: number) { return swatchAt(i); }
  protected granted(roleId: string, key: string): boolean { return this.grants()[roleId]?.has(key) ?? false; }
  protected busyCell(roleId: string, key: string): boolean { return this.pending().has(`${roleId}|${key}`); }
  protected count(roleId: string): number { return this.grants()[roleId]?.size ?? 0; }
  protected cellDisabled(roleId: string, key: string): boolean {
    if (this.busyCell(roleId, key)) return true;
    return this.granted(roleId, key) ? !this.canRemove() : !this.canGrant();
  }

  protected async create(): Promise<void> { await this.openForm({}); }
  protected async edit(role: RoleListItem): Promise<void> { await this.openForm({ role }); }

  protected async remove(role: RoleListItem): Promise<void> {
    const data: ConfirmData = { title: this.language.t('common.delete'), body: this.language.t('roles.deleteConfirm', { name: this.name(role) }), confirm: this.language.t('common.delete'), danger: true };
    if (!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '460px' }).afterClosed()))) return;
    try {
      await firstValueFrom(this.api.deleteRole(role.id));
      this.snack.open(this.language.t('roles.deleted'), undefined, { duration: 3000 });
      await this.load();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    }
  }

  protected async toggle(role: RoleSummary, key: string, label: string): Promise<void> {
    const cell = `${role.id}|${key}`;
    if (this.pending().has(cell)) return;
    const next = !this.granted(role.id, key);
    this.setCell(role.id, key, next);
    this.pending.update((s) => new Set(s).add(cell));
    try {
      await firstValueFrom(this.api.setCell(role.id, key, next));
      const msg = next ? 'roles.matrix.grantedMsg' : 'roles.matrix.removedMsg';
      this.snack.open(this.language.t(msg, { permission: label, role: this.name(role) }), undefined, { duration: 3500 });
    } catch (e) {
      this.setCell(role.id, key, !next);
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.pending.update((s) => { const n = new Set(s); n.delete(cell); return n; });
    }
  }

  private setCell(roleId: string, key: string, on: boolean): void {
    this.grants.update((all) => {
      const set = new Set(all[roleId] ?? []);
      if (on) set.add(key); else set.delete(key);
      return { ...all, [roleId]: set };
    });
  }

  private async openForm(data: RoleFormData): Promise<void> {
    const ref = this.dialog.open<RoleFormDialogComponent, RoleFormData, boolean>(RoleFormDialogComponent, { data, width: '620px', maxWidth: '96vw' });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.load();
    }
  }

  private async load(): Promise<void> {
    this.error.set('');
    try {
      const [roles, matrix] = await Promise.all([
        firstValueFrom(this.api.roles()),
        this.canSeeMatrix() ? firstValueFrom(this.api.matrix()) : Promise.resolve(null),
      ]);
      this.roles.set(roles);
      if (matrix) {
        this.matrix.set(matrix);
        this.grants.set(Object.fromEntries(Object.entries(matrix.grants).map(([id, keys]) => [id, new Set(keys)])));
      }
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
