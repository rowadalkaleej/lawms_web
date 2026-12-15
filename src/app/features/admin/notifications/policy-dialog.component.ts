import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { ActionPolicy, ActionPolicyRequest } from '../../../core/notifications/notifications.models';
import { RoleListItem } from '../admin.models';

export interface PolicyDialogData { policy: ActionPolicy; roles: RoleListItem[]; }

const hours = (m: number | null) => (m === null ? null : Math.round((m / 60) * 100) / 100);
const minutes = (h: number | null) => (h === null || (h as unknown) === '' ? null : Math.round(Number(h) * 60));

/** Times and escalation roles of one priority (09 §3, Q17). Times are entered in hours. */
@Component({
  selector: 'lawms-policy-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'notifications.admin.policyTitle' | t: { priority: ('notifications.priority.' + data.policy.priority | t) } }}</h2>
    <mat-dialog-content>
      @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
      <p class="hint">{{ (data.policy.timing === 'working_time' ? 'notifications.admin.hoursWorking' : 'notifications.admin.hoursAny') | t }}</p>
      <div class="grid">
        <mat-form-field appearance="outline"><mat-label>{{ 'notifications.admin.firstAfter' | t }}</mat-label>
          <input matInput type="number" min="0.25" step="0.25" [(ngModel)]="first" required data-testid="policy-first" /><span matTextSuffix>{{ 'notifications.admin.hoursUnit' | t }}</span></mat-form-field>
        <mat-form-field appearance="outline"><mat-label>{{ 'notifications.admin.repeatEvery' | t }}</mat-label>
          <input matInput type="number" min="0.25" step="0.25" [(ngModel)]="repeat" required data-testid="policy-repeat" /><span matTextSuffix>{{ 'notifications.admin.hoursUnit' | t }}</span></mat-form-field>
        <mat-form-field appearance="outline"><mat-label>{{ 'notifications.admin.escalateAfter' | t }}</mat-label>
          <input matInput type="number" min="0.25" step="0.25" [(ngModel)]="escalate" data-testid="policy-escalate" /><span matTextSuffix>{{ 'notifications.admin.hoursUnit' | t }}</span>
          <mat-hint>{{ 'notifications.admin.escalateEmpty' | t }}</mat-hint></mat-form-field>
      </div>
      <mat-form-field appearance="outline" class="full"><mat-label>{{ 'notifications.admin.escalationRoles' | t }}</mat-label>
        <mat-select multiple [(ngModel)]="roles1" data-testid="policy-roles">
          @for (r of data.roles; track r.id) { <mat-option [value]="r.id">{{ language.pick(r.nameAr, r.nameEn) }}</mat-option> }
        </mat-select></mat-form-field>
      <mat-form-field appearance="outline" class="full"><mat-label>{{ 'notifications.admin.secondEscalationRoles' | t }}</mat-label>
        <mat-select multiple [(ngModel)]="roles2">
          @for (r of data.roles; track r.id) { <mat-option [value]="r.id">{{ language.pick(r.nameAr, r.nameEn) }}</mat-option> }
        </mat-select></mat-form-field>
      <mat-checkbox [(ngModel)]="notifyAssigner">{{ 'notifications.admin.notifyAssigner' | t }}</mat-checkbox>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" (click)="save()" [disabled]="saving()" data-testid="policy-save">{{ 'common.save' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .full { width: 100%; }
    .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0 0 12px; }
    @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class PolicyDialogComponent {
  protected readonly data = inject<PolicyDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PolicyDialogComponent, ActionPolicy>);
  private readonly api = inject(NotificationsApi);
  protected readonly language = inject(LanguageService);
  protected readonly error = signal('');
  protected readonly saving = signal(false);

  protected first = hours(this.data.policy.firstAfterMinutes);
  protected repeat = hours(this.data.policy.repeatEveryMinutes);
  protected escalate = hours(this.data.policy.escalateAfterMinutes);
  protected roles1 = this.data.policy.escalationRoles.map((r) => r.id);
  protected roles2 = this.data.policy.secondEscalationRoles.map((r) => r.id);
  protected notifyAssigner = this.data.policy.notifyAssigner;

  protected async save(): Promise<void> {
    const p = this.data.policy;
    const body: ActionPolicyRequest = {
      enabled: p.enabled, timing: p.timing,
      firstAfterMinutes: minutes(this.first) ?? 0, repeatEveryMinutes: minutes(this.repeat) ?? 0, escalateAfterMinutes: minutes(this.escalate),
      escalationRoleIds: this.roles1, secondEscalationRoleIds: this.roles2, notifyAssigner: this.notifyAssigner,
    };
    this.saving.set(true);
    try {
      this.ref.close(await firstValueFrom(this.api.setPolicy(p.priority, body)));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }
}

/** The request that keeps everything of a policy and changes some fields. */
export function policyRequest(p: ActionPolicy, patch: Partial<ActionPolicyRequest> = {}): ActionPolicyRequest {
  return {
    enabled: p.enabled, timing: p.timing, firstAfterMinutes: p.firstAfterMinutes, repeatEveryMinutes: p.repeatEveryMinutes,
    escalateAfterMinutes: p.escalateAfterMinutes, escalationRoleIds: p.escalationRoles.map((r) => r.id),
    secondEscalationRoleIds: p.secondEscalationRoles.map((r) => r.id), notifyAssigner: p.notifyAssigner, ...patch,
  };
}
