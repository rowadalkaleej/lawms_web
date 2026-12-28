import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { WorkItemListItem, PersonOption } from '../../work-items/data/work-item.models';
import { WorkItemsApi } from '../../work-items/data/work-items.api';
import { REPORT_LEVELS, ReportLevel, ReportTemplateOption } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';
import { reportNotOnItem } from '../dialogs/report-dialogs';

/** The work item (or task) a new report is prepared on, from its page. */
export interface ReportItemPick { id: string; reference: string; title: string; level?: string | null; }

/**
 * New report (design row 5 A: one form in the side panel; a page on phones): template, title, addressed to,
 * work item, level, due date, contributors. On save it opens the new draft.
 */
@Component({
  selector: 'lawms-create-report',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, RouterLink, TranslatePipe, IconComponent,
    PersonPickerComponent,
  ],
  host: { '[class.in-panel]': 'inPanel()' },
  templateUrl: './create-report.component.html',
  styleUrl: './create-report.component.scss',
})
export class CreateReportComponent {
  readonly inPanel = input(false);
  readonly workItem = input<ReportItemPick | null>(null);
  readonly task = input<ReportItemPick | null>(null);

  private readonly api = inject(ReportsApi);
  private readonly workItems = inject(WorkItemsApi);
  protected readonly store = inject(ReportsStore);
  private readonly router = inject(Router);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly LEVELS = REPORT_LEVELS;

  protected readonly templateId = signal('');
  protected readonly title = signal('');
  protected readonly addressedTo = signal('');
  protected readonly item = signal<ReportItemPick | null>(null);
  protected readonly itemQuery = signal('');
  protected readonly itemOptions = signal<WorkItemListItem[]>([]);
  protected readonly level = signal<ReportLevel>('internal');
  protected readonly dueDate = signal('');
  protected readonly contributors = signal<PersonOption[]>([]);
  protected readonly readers = signal<PersonOption[]>([]);
  protected readonly onlyMe = signal(false);
  protected readonly contributorIds = computed(() => this.contributors().map((p) => p.user.id));
  /** Restricted and nobody named: "only me" must be confirmed. On a restricted work item its people see the report too. */
  protected readonly alone = computed(() => this.level() !== 'internal' && !this.contributors().length && !this.readers().length
    && (this.item()?.level !== 'restricted' || this.askOnlyMe()));
  private readonly askOnlyMe = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly confirmAdd = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected readonly templates = computed(() => this.store.meta()?.templates ?? []);
  protected readonly template = computed(() => this.templates().find((t) => t.id === this.templateId()) ?? null);
  protected readonly today = computed(() => this.store.meta()?.today ?? new Date().toISOString().slice(0, 10));
  protected readonly valid = computed(() => !!this.templateId() && this.title().trim().length >= 3 && (!this.alone() || this.onlyMe()));
  /** A report is never below its work item's level. */
  protected readonly levels = computed(() => {
    const min = this.item()?.level;
    const i = min ? REPORT_LEVELS.indexOf(min as ReportLevel) : 0;
    return REPORT_LEVELS.slice(Math.max(0, i));
  });

  constructor() {
    void this.store.ensureMeta(true).then((m) => { if (!this.templateId() && m.templates.length === 1) this.templateId.set(m.templates[0].id); }).catch(() => undefined);
    queueMicrotask(() => {
      const w = this.workItem() ?? null;
      if (w) this.setItem(w);
    });
  }

  protected tplName(t: ReportTemplateOption): string { return this.language.pick(t.nameAr, t.nameEn); }
  protected tplSections(t: ReportTemplateOption): string { return t.sections.map((s) => this.language.pick(s.titleAr, s.titleEn)).join('، '); }

  protected onItemInput(value: string | WorkItemListItem): void {
    if (typeof value !== 'string') return;
    this.itemQuery.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const q = value.trim();
      if (q.length < 2) { this.itemOptions.set([]); return; }
      const r = await firstValueFrom(this.workItems.list({ tab: 'active', q, page: 1, pageSize: 10 })).catch(() => null);
      this.itemOptions.set(r?.items ?? []);
    }, 250);
  }
  protected pickItem(i: WorkItemListItem): void { this.setItem({ id: i.id, reference: i.reference, title: i.title, level: i.confidentiality }); this.itemQuery.set(''); this.itemOptions.set([]); }
  protected clearItem(): void { this.item.set(null); this.confirmAdd.set(false); }
  private setItem(w: ReportItemPick): void {
    this.item.set(w);
    const min = w.level ? REPORT_LEVELS.indexOf(w.level as ReportLevel) : 0;
    if (REPORT_LEVELS.indexOf(this.level()) < min) this.level.set(REPORT_LEVELS[min]);
  }

  protected cancel(): void { if (this.inPanel()) this.panel.close(); else void this.router.navigate(['/reports']); }

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});
    try {
      const r = await firstValueFrom(this.api.create({
        templateId: this.templateId(), title: this.title().trim(), addressedTo: this.addressedTo().trim() || null, workItemId: this.item()?.id ?? null,
        taskId: this.task()?.id ?? null, level: this.level(), dueDate: this.dueDate() || null, contributorIds: this.contributors().map((p) => p.user.id),
        confirmAddToWorkItem: this.confirmAdd(), readerIds: this.level() === 'internal' ? [] : this.readers().map((p) => p.user.id),
        onlyMe: this.alone() && this.onlyMe(),
      }));
      this.store.notifyChanged(r.reference);
      this.snack.open(this.language.t('reports.create.done', { reference: r.reference }), undefined, { duration: 6000 });
      if (this.inPanel()) this.panel.close();
      void this.router.navigate(['/reports', r.reference], { replaceUrl: !this.inPanel() });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'Report.PeopleRequired') this.askOnlyMe.set(true);
      const t4 = reportNotOnItem(e);
      if (t4?.canAdd && !this.confirmAdd()) this.confirmAdd.set(true);
      else { this.error.set(errorMessage(this.language, e)); this.errors.set(fieldErrors(e)); }
    } finally {
      this.busy.set(false);
    }
  }
}
