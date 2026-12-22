import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { AdminApi } from '../../admin/admin.api';
import { RoleListItem } from '../../admin/admin.models';
import { PersonOption } from '../../work-items/data/work-item.models';
import { ReportTemplateDetail, ReportTemplateSection } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';

interface StepDraft { nameEn: string; nameAr: string; kind: 'role' | 'user'; roleId: string; user: PersonOption[]; }
const MAX_STEPS = 3;

/**
 * Template editor in the side panel (design row 8 A): names, type, sections (from the standard list or custom; order,
 * required, guidance), required attachments (a reminder only), and up to three approval steps, each a role (the
 * author picks one person at submit) or one named person. A change applies to new reports only.
 */
@Component({
  selector: 'lawms-report-template-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatMenuModule, MatSelectModule, MatSlideToggleModule, TranslatePipe, IconComponent,
    PersonPickerComponent,
  ],
  templateUrl: './report-template-editor.component.html',
  styleUrl: './report-template-editor.component.scss',
})
export class ReportTemplateEditorComponent {
  readonly templateId = input<string | null>(null);

  private readonly api = inject(ReportsApi);
  private readonly admin = inject(AdminApi);
  protected readonly store = inject(ReportsStore);
  private readonly panel = inject(SidePanel);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);

  protected readonly loaded = signal<ReportTemplateDetail | null>(null);
  protected readonly roles = signal<RoleListItem[]>([]);
  protected readonly nameEn = signal('');
  protected readonly nameAr = signal('');
  protected readonly description = signal('');
  protected readonly typeId = signal('');
  protected readonly attachments = signal('');
  protected readonly sections = signal<ReportTemplateSection[]>([]);
  protected readonly steps = signal<StepDraft[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly MAX_STEPS = MAX_STEPS;

  protected readonly presets = computed(() => (this.store.meta()?.standardSections ?? []).filter((p) => !this.sections().some((s) => s.key === p.key)));
  protected readonly hasRecs = computed(() => this.sections().some((s) => s.kind === 'recommendations'));
  protected readonly valid = computed(() => {
    const n = (v: string) => v.trim().length >= 3 && v.trim().length <= 100;
    return n(this.nameEn()) && n(this.nameAr()) && !!this.typeId() && this.sections().length > 0
      && this.sections().every((s) => s.titleEn.trim() && s.titleAr.trim())
      && this.steps().every((s) => n(s.nameEn) && n(s.nameAr) && (s.kind === 'role' ? !!s.roleId : s.user.length === 1));
  });

  constructor() {
    void this.store.ensureMeta().then((m) => { if (!this.typeId() && m.types[0]) this.typeId.set(m.types.find((t) => t.isActive)?.id ?? m.types[0].id); }).catch(() => undefined);
    const roles = firstValueFrom(this.admin.roles()).then((r) => this.roles.set(r.filter((x) => x.isActive))).catch(() => undefined);
    effect(() => {
      const id = this.templateId();
      untracked(() => {
        if (!id) { if (!this.sections().length) this.addPreset('background'); return; }
        Promise.all([roles, firstValueFrom(this.api.template(id))]).then(([, t]) => this.fill(t)).catch((e) => this.error.set(errorMessage(this.language, e)));
      });
    });
  }

  private fill(t: ReportTemplateDetail): void {
    this.loaded.set(t);
    this.nameEn.set(t.nameEn); this.nameAr.set(t.nameAr); this.description.set(t.description ?? ''); this.typeId.set(t.type.id);
    this.attachments.set(t.requiredAttachments.join('\n'));
    this.sections.set(t.sections.map((s) => ({ ...s })));
    this.steps.set(t.steps.map((s) => ({
      nameEn: s.nameEn, nameAr: s.nameAr, kind: s.user ? 'user' : 'role', roleId: s.role ? this.roles().find((r) => r.name === s.role!.key || r.nameEn === s.role!.nameEn)?.id ?? '' : '',
      user: s.user ? [{ user: s.user, jobTitleEn: null, jobTitleAr: null, isAvailable: true }] : [],
    })));
  }

  // ── sections ──
  protected addPreset(key: string): void {
    const p = this.store.meta()?.standardSections.find((x) => x.key === key);
    const en = p?.nameEn ?? 'Background';
    const ar = p?.nameAr ?? 'الخلفية';
    this.sections.update((l) => [...l, { key, titleEn: en, titleAr: ar, kind: key === 'recommendations' ? 'recommendations' : 'text', isRequired: false, guidance: null, defaultText: null }]);
  }
  protected addCustom(): void {
    let n = this.sections().length + 1;
    while (this.sections().some((s) => s.key === `section_${n}`)) n++;
    this.sections.update((l) => [...l, { key: `section_${n}`, titleEn: '', titleAr: '', kind: 'text', isRequired: false, guidance: null, defaultText: null }]);
  }
  protected patchSection(i: number, patch: Partial<ReportTemplateSection>): void { this.sections.update((l) => l.map((s, x) => (x === i ? { ...s, ...patch } : s))); }
  protected moveSection(i: number, by: -1 | 1): void {
    const l = [...this.sections()];
    const j = i + by;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    this.sections.set(l);
  }
  protected removeSection(i: number): void { this.sections.update((l) => l.filter((_, x) => x !== i)); }

  // ── approval steps (0 to 3) ──
  protected addStep(): void {
    if (this.steps().length >= MAX_STEPS) return;
    const n = this.steps().length + 1;
    this.steps.update((l) => [...l, { nameEn: `Approval ${n}`, nameAr: `اعتماد ${n}`, kind: 'role', roleId: '', user: [] }]);
  }
  protected patchStep(i: number, patch: Partial<StepDraft>): void { this.steps.update((l) => l.map((s, x) => (x === i ? { ...s, ...patch } : s))); }
  protected removeStep(i: number): void { this.steps.update((l) => l.filter((_, x) => x !== i)); }

  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true);
    this.error.set('');
    const body = {
      nameEn: this.nameEn().trim(), nameAr: this.nameAr().trim(), description: this.description().trim() || null, reportTypeId: this.typeId(),
      requiredAttachments: this.attachments().split('\n').map((a) => a.trim()).filter(Boolean),
      sections: this.sections().map((s) => ({ ...s, titleEn: s.titleEn.trim(), titleAr: s.titleAr.trim(), guidance: s.guidance?.trim() || null })),
      steps: this.steps().map((s) => ({ nameEn: s.nameEn.trim(), nameAr: s.nameAr.trim(), roleId: s.kind === 'role' ? s.roleId : null, userId: s.kind === 'user' ? s.user[0]?.user.id ?? null : null })),
      version: this.loaded()?.version ?? null,
    };
    try {
      const id = this.loaded()?.id;
      const t = await firstValueFrom(id ? this.api.updateTemplate(id, body) : this.api.createTemplate(body));
      this.fill(t);
      void this.store.ensureMeta(true).catch(() => undefined);
      this.snack.open(this.language.t('reports.templates.saved'), undefined, { duration: 4000 });
      if (!id) this.panel.close();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  protected panelClose(): void { this.panel.close(); }

  protected async toggleActive(): Promise<void> {
    const t = this.loaded();
    if (!t) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.activateTemplate(t.id, !t.isActive, t.version));
      this.fill(await firstValueFrom(this.api.template(t.id)));
      void this.store.ensureMeta(true).catch(() => undefined);
    } catch (e) { this.error.set(errorMessage(this.language, e)); } finally { this.busy.set(false); }
  }

  protected async copy(): Promise<void> {
    const t = this.loaded();
    if (!t) return;
    this.busy.set(true);
    try {
      const c = await firstValueFrom(this.api.copyTemplate(t.id));
      this.snack.open(this.language.t('reports.templates.copied'), undefined, { duration: 4000 });
      this.panel.open({ component: ReportTemplateEditorComponent, inputs: { templateId: c.id }, title: 'reports.templates.edit', fullPageUrl: ['/admin/templates'] });
    } catch (e) { this.error.set(errorMessage(this.language, e)); } finally { this.busy.set(false); }
  }
}
