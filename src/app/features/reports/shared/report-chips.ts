import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { ReportStatus, ReportStep } from '../data/report.models';

/** Report status chip. */
@Component({
  selector: 'lawms-report-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip" [class]="'rs-' + status()" data-testid="report-status">{{ language.t('reports.status.' + status()) }}</span>`,
})
export class ReportStatusChipComponent {
  readonly status = input.required<ReportStatus>();
  protected readonly language = inject(LanguageService);
}

/** "Version 2" chip. */
@Component({
  selector: 'lawms-report-version',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="wi-chip ver" data-testid="report-version">{{ language.t('reports.versionN', { n: n() }) }}</span>`,
  styles: `.ver { background: #fff; color: var(--lawms-navy); border: 1px solid #b8c4dd; }`,
})
export class ReportVersionChipComponent {
  readonly n = input.required<number>();
  protected readonly language = inject(LanguageService);
}

/**
 * The approval steps as a bar (panel row 2 A): Draft, then one dot per step, then Approved. Done steps green,
 * the open step orange with "waiting for …", later steps grey. `aria-current` marks the open step.
 */
@Component({
  selector: 'lawms-report-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <ol class="steps" [class.compact]="compact()" [attr.aria-label]="language.t('reports.steps.label')" data-testid="report-steps">
      <li class="done"><span class="dot"><lawms-icon name="check" [size]="13" /></span><span class="t">{{ language.t('reports.steps.draft') }}</span></li>
      @for (s of steps(); track s.position) {
        <li [class]="s.state ?? 'waiting'" [attr.aria-current]="s.state === 'current' ? 'step' : null">
          <span class="dot">@if (s.state === 'approved') { <lawms-icon name="check" [size]="13" /> } @else { {{ s.position }} }</span>
          <span class="t">{{ language.pick(s.nameAr, s.nameEn) }}
            @if (who(s); as w) { <small>{{ s.state === 'current' ? language.t('reports.steps.waitingFor', { name: w }) : w }}</small> }</span>
        </li>
      }
      <li [class]="final() ? 'done' : 'waiting'"><span class="dot">@if (final()) { <lawms-icon name="check" [size]="13" /> } @else { <lawms-icon name="stamp" [size]="13" /> }</span>
        <span class="t">{{ language.t(status() === 'issued' ? 'reports.status.issued' : 'reports.status.approved') }}</span></li>
    </ol>
  `,
  styles: `
    .steps { list-style: none; margin: 0; padding: 0; display: flex; gap: 6px; align-items: flex-start; overflow-x: auto; }
    li { flex: 1 1 0; min-width: 92px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; position: relative; font-size: 13px; color: var(--lawms-muted); }
    li:not(:last-child)::after { content: ''; position: absolute; top: 13px; inset-inline-start: calc(50% + 16px); width: calc(100% - 26px); height: 2px; background: var(--lawms-line); }
    li.done::after, li.approved::after { background: var(--lawms-green); }
    .dot { width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: #eef0f3; color: #4a4f5a; font-size: 12.5px; font-weight: 700; z-index: 1; }
    li.done .dot, li.approved .dot { background: var(--lawms-green); color: #fff; }
    li.current .dot { background: var(--lawms-orange); color: #fff; box-shadow: 0 0 0 4px #fde6cf; }
    li.current .t { color: var(--lawms-ink); font-weight: 600; }
    .t { display: flex; flex-direction: column; gap: 2px; line-height: 1.4; }
    small { font-weight: 400; color: var(--lawms-muted); font-size: 12px; }
    .compact li { min-width: 70px; font-size: 12px; }
  `,
})
export class ReportStepsComponent {
  readonly steps = input.required<ReportStep[]>();
  readonly status = input.required<ReportStatus>();
  readonly compact = input(false);
  protected readonly language = inject(LanguageService);
  protected readonly final = computed(() => this.status() === 'approved' || this.status() === 'issued');
  protected who(s: ReportStep): string {
    const u = s.approver ?? s.user;
    return u ? this.language.pick(u.fullNameAr, u.fullNameEn) : s.role ? this.language.pick(s.role.nameAr, s.role.nameEn) : '';
  }
}

export const REPORT_CHIPS = [ReportStatusChipComponent, ReportVersionChipComponent, ReportStepsComponent] as const;
