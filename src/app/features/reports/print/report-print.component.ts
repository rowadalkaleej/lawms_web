import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { LogoComponent } from '../../../core/ui/logo.component';
import { formatDate, formatDateTime } from '../../../core/util/format';
import { UserReference } from '../../admin/admin.models';
import { MarkdownViewComponent } from '../../tasks/shared/markdown-editor.component';
import { personName } from '../../work-items/shared/chips';
import { ApprovalHistoryItem, ReportDetail, ReportVersionDetail } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';

interface PrintSection { key: string; title: string; kind: string; body: string | null; }

/**
 * Print layout (design row 9 B: a cover page, then the body). No app chrome; A4 with the reference, version and
 * status on every page and "page n of m" at the foot. Drafts carry a "Draft, not approved" watermark; restricted
 * and restricted reports a banner. Printing a non-internal report is logged first (`/print-log`).
 */
@Component({
  selector: 'lawms-report-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent, LogoComponent, MarkdownViewComponent],
  templateUrl: './report-print.component.html',
  styleUrl: './report-print.component.scss',
})
export class ReportPrintComponent {
  readonly reference = input.required<string>();
  /** ?v=n: print that frozen version. */
  readonly v = input<string | null>(null);

  private readonly api = inject(ReportsApi);
  protected readonly language = inject(LanguageService);
  protected readonly report = signal<ReportDetail | null>(null);
  protected readonly version = signal<ReportVersionDetail | null>(null);
  protected readonly history = signal<ApprovalHistoryItem[]>([]);
  protected readonly error = signal('');
  protected readonly ready = signal(false);

  protected readonly draft = computed(() => {
    const r = this.report();
    if (!r) return false;
    return !this.version() && (r.status === 'draft' || r.status === 'in_approval') && r.showingVersion === r.versionNumber;
  });
  protected readonly versionNumber = computed(() => this.version()?.version.versionNumber ?? this.report()?.showingVersion ?? 1);
  protected readonly title = computed(() => this.version()?.snapshot.title ?? this.report()?.title ?? '');
  protected readonly level = computed(() => this.version()?.snapshot.effectiveLevel ?? this.report()?.effectiveLevel ?? 'internal');
  protected readonly sections = computed<PrintSection[]>(() => {
    const v = this.version();
    if (v) return v.snapshot.sections.map((s) => ({ key: s.key, title: this.language.pick(s.titleAr, s.titleEn), kind: s.kind, body: s.body }));
    return (this.report()?.sections ?? []).map((s) => ({ key: s.key, title: this.language.pick(s.titleAr, s.titleEn), kind: s.kind, body: s.body }));
  });
  protected readonly recommendations = computed(() => this.version()?.snapshot.recommendations ?? this.report()?.recommendations.map((r) => ({ id: r.id, number: r.number ?? 0, text: r.text })) ?? []);
  /** The approvals of the printed version, in order (the approval block on the cover). */
  protected readonly approvals = computed(() => this.history().filter((h) => (h.action === 'approved' || h.action === 'finalised' || h.action === 'approved_by_default') && h.versionNumber === this.versionNumber())
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)));

  constructor() {
    effect(() => {
      const ref = this.reference();
      const v = Number(this.v());
      untracked(() => void this.load(ref, Number.isFinite(v) && v > 0 ? v : null));
    });
  }

  protected name(u: UserReference | null | undefined): string { return personName(this.language, u); }
  protected date(d: string | null | undefined): string { return d ? formatDate(d.length === 10 ? `${d}T00:00:00` : d, this.language.lang()) : ''; }
  protected dateTime(d: string | null | undefined): string { return d ? formatDateTime(d, this.language.lang()) : ''; }
  protected stepName(h: ApprovalHistoryItem): string { return h.stepNameAr || h.stepNameEn ? this.language.pick(h.stepNameAr ?? '', h.stepNameEn ?? '') : ''; }

  protected async print(): Promise<void> {
    const r = this.report();
    if (!r) return;
    if (this.level() !== 'internal') await firstValueFrom(this.api.printLog(r.id, this.version()?.version.versionNumber ?? null)).catch(() => undefined);
    window.print();
  }

  private async load(reference: string, n: number | null): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.get(reference));
      this.report.set(r);
      const [h, v] = await Promise.all([
        firstValueFrom(this.api.history(r.id)).catch(() => [] as ApprovalHistoryItem[]),
        n ? firstValueFrom(this.api.version(r.id, n)) : Promise.resolve(null),
      ]);
      this.history.set(h);
      this.version.set(v);
      this.ready.set(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
