import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { ReportTemplateListItem } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportTemplateEditorComponent } from './report-template-editor.component';

/** Report templates (design row 8 A): a list, and the editor in the side panel. */
@Component({
  selector: 'lawms-report-templates',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ 'reports.templates.title' | t }}</h1><p>{{ 'reports.templates.subtitle' | t }}</p></div>
      <button mat-flat-button class="lawms-cta" type="button" (click)="open(null)" data-testid="new-template"><lawms-icon name="plus" [size]="18" class="gap" />{{ 'reports.templates.new' | t }}</button>
    </div>
    <section class="lawms-card card">
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
      <div class="scroll">
        <table [attr.aria-busy]="loading()">
          <thead><tr>
            <th scope="col">{{ 'reports.templates.name' | t }}</th><th scope="col">{{ 'reports.fields.type' | t }}</th>
            <th scope="col">{{ 'reports.templates.steps' | t }}</th><th scope="col">{{ 'reports.templates.sections' | t }}</th>
            <th scope="col">{{ 'reports.templates.reports' | t }}</th><th scope="col">{{ 'reports.templates.state' | t }}</th>
          </tr></thead>
          <tbody>
            @for (t of items(); track t.id) {
              <tr data-testid="template-row" [class.selected]="panel.isOpen('templateId', t.id)" [class.off]="!t.isActive">
                <td><a href="#" class="ttl" (click)="$event.preventDefault(); open(t.id)">{{ language.pick(t.nameAr, t.nameEn) }}</a>
                  <small class="muted">{{ 'reports.templates.versionUpdated' | t: { n: t.templateVersion, date: date(t.updatedAt) } }}</small></td>
                <td>{{ language.pick(t.type.nameAr, t.type.nameEn) }}</td>
                <td>{{ t.steps ? ('reports.stepsCount' | t: { n: t.steps }) : ('reports.noApproval' | t) }}</td>
                <td>{{ t.sections }}</td>
                <td>{{ t.reports }}</td>
                <td><span class="wi-chip" [class.on]="t.isActive">{{ (t.isActive ? 'reports.templates.active' : 'reports.templates.inactive') | t }}</span></td>
              </tr>
            } @empty { @if (!loading()) { <tr><td colspan="6" class="empty">{{ 'reports.templates.empty' | t }}</td></tr> } }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 18px; }
    .gap { margin-inline-end: 6px; }
    .card { padding: 8px 20px 12px; }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 14.5px; }
    th { text-align: start; font-weight: 500; font-size: 13.5px; color: var(--lawms-muted); padding: 10px 12px; border-bottom: 1px solid var(--lawms-line); white-space: nowrap; }
    td { padding: 12px; border-bottom: 1px solid var(--lawms-line); vertical-align: middle; }
    td small { display: block; margin-top: 2px; }
    tr.selected td { background: #f6f9fe; } tr.off td { color: var(--lawms-muted); }
    .ttl { color: var(--lawms-ink); font-weight: 600; text-decoration: none; } .ttl:hover { text-decoration: underline; color: var(--lawms-navy); }
    .muted { color: var(--lawms-muted); font-size: 12.5px; }
    .wi-chip.on { background: #e3f5ea; color: var(--lawms-green-text); }
    .empty { text-align: center; color: var(--lawms-muted); padding: 36px 12px; }
  `,
})
export class ReportTemplatesComponent {
  private readonly api = inject(ReportsApi);
  protected readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly items = signal<ReportTemplateListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  constructor() { void this.load(); }

  protected date(d: string | null): string { return d ? formatDate(d, this.language.lang()) : '—'; }

  protected open(templateId: string | null): void {
    this.panel.open({
      component: ReportTemplateEditorComponent, inputs: { templateId }, title: templateId ? 'reports.templates.edit' : 'reports.templates.new', fullPageUrl: ['/admin/templates'],
      onClose: () => void this.load(),
    });
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try { this.items.set(await firstValueFrom(this.api.templates(true))); this.error.set(''); }
    catch (e) { this.error.set(errorMessage(this.language, e)); }
    finally { this.loading.set(false); }
  }
}
