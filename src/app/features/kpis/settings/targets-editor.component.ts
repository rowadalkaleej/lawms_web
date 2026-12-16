import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { KpiApi } from '../data/kpi.api';
import { KpiDefinition, KpiTargetInput } from '../data/kpi.models';

interface Row { def: KpiDefinition; target: number | null; margin: number; }

/** KPI targets (X3): one overall target per KPI; empty removes it. Edited by performance.view_team holders. */
@Component({
  selector: 'lawms-kpi-targets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule],
  template: `
    <p class="muted">{{ t('kpi.targets.hint') }}</p>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    <table class="tbl" data-testid="kpi-targets">
      <thead><tr><th>{{ t('performance.kpi') }}</th><th>{{ t('kpi.targets.direction') }}</th><th>{{ t('kpi.target') }}</th><th>{{ t('kpi.targets.margin') }}</th></tr></thead>
      <tbody>
        @for (r of rows(); track r.def.code; let i = $index) {
          <tr>
            <td>{{ language.pick(r.def.nameAr, r.def.nameEn) }} <small class="u">({{ t('kpi.units.' + r.def.unit) }})</small></td>
            <td>{{ r.def.direction === 'lower' ? '≤' : '≥' }}</td>
            <td><input type="number" class="in" min="0" [ngModel]="r.target" (ngModelChange)="set(i, 'target', $event)" [disabled]="!canEdit" [attr.aria-label]="t('kpi.target')" [attr.data-testid]="'target-' + r.def.code" /></td>
            <td><input type="number" class="in" min="0" [ngModel]="r.margin" (ngModelChange)="set(i, 'margin', $event)" [disabled]="!canEdit || r.target === null" [attr.aria-label]="t('kpi.targets.margin')" /></td>
          </tr>
        }
      </tbody>
    </table>
    @if (canEdit) {
      <div class="foot"><button mat-flat-button type="button" (click)="save()" [disabled]="busy() || !dirty()" data-testid="targets-save">{{ t('common.save') }}</button></div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .muted { color: var(--lawms-muted); font-size: 13.5px; margin: 0; line-height: 1.7; }
    .tbl { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tbl th { text-align: start; font-weight: 500; color: var(--lawms-muted); font-size: 13px; padding: 8px; border-bottom: 1px solid var(--lawms-line); }
    .tbl td { padding: 8px; border-bottom: 1px solid var(--lawms-line); }
    .u { color: var(--lawms-muted); }
    .in { width: 90px; height: 34px; border: 1px solid #b8c4dd; border-radius: 10px; padding: 0 10px; font: inherit; }
    .foot { display: flex; justify-content: flex-end; }
  `,
})
export class TargetsEditorComponent {
  private readonly api = inject(KpiApi);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly canEdit = inject(AuthStore).has(P.performance.viewTeam);
  protected readonly rows = signal<Row[]>([]);
  private initial = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly dirty = computed(() => JSON.stringify(this.rows().map((r) => [r.target, r.margin])) !== this.initial);

  constructor() { void this.load(); }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected set(i: number, key: 'target' | 'margin', v: number | string | null): void {
    const n = v === '' || v === null || v === undefined ? null : Number(v);
    this.rows.update((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: key === 'margin' ? (n ?? 0) : n } : r)));
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const body: KpiTargetInput[] = this.rows().map((r) => ({ kpiCode: r.def.code, target: r.target, warnMargin: r.margin }));
      await firstValueFrom(this.api.saveTargets(body));
      this.api.dropDefinitions();
      this.snack.open(this.t('workItems.settings.saved'), undefined, { duration: 3000 });
      await this.load();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.api.dropDefinitions();
      const [defs, targets] = await Promise.all([firstValueFrom(this.api.definitions()), firstValueFrom(this.api.targets())]);
      const rows = defs.kpis.filter((k) => k.available && k.direction !== 'neutral').map((def) => {
        const t = targets.find((x) => x.kpiCode === def.code);
        return { def, target: t ? Number(t.target) : null, margin: t ? Number(t.warnMargin) : def.unit === 'percent' ? 5 : 0 };
      });
      this.rows.set(rows);
      this.initial = JSON.stringify(rows.map((r) => [r.target, r.margin]));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
