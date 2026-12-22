import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { CHIPS } from '../../work-items/shared/chips';
import { CreateReportComponent, ReportItemPick } from '../create/create-report.component';
import { ReportListItem } from '../data/report.models';
import { ReportsApi } from '../data/reports.api';
import { ReportsStore } from '../data/reports.store';
import { ReportDetailComponent } from '../detail/report-detail.component';
import { REPORT_CHIPS } from '../shared/report-chips';

/** "Reports" on a work item (06-frontend §2): the item's reports and "New report" when `add_report` is allowed. */
@Component({
  selector: 'lawms-record-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, ...CHIPS, ...REPORT_CHIPS],
  template: `
    <ul class="list" data-testid="record-reports">
      @for (r of items(); track r.id) {
        <li><a href="#" (click)="$event.preventDefault(); open(r.reference)" class="ttl">{{ r.title }}</a>
          <span class="ref ltr">{{ r.reference }}</span><lawms-report-status [status]="r.status" />
          @if (r.dueDate) { <lawms-wi-due [date]="r.dueDate" [overdue]="r.overdue" /> }</li>
      } @empty { <li class="muted">{{ 'reports.record.empty' | t }}</li> }
    </ul>
    @if (canAdd()) { <button mat-button type="button" (click)="create()" data-testid="record-new-report"><lawms-icon name="plus" [size]="15" class="gap" />{{ 'reports.new' | t }}</button> }
  `,
  styles: `
    .list { list-style: none; margin: 0; padding: 0; }
    li { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 8px 0; border-bottom: 1px solid var(--lawms-line); font-size: 14px; }
    li:last-child { border-bottom: 0; }
    .ttl { flex: 1 1 200px; min-width: 0; color: var(--lawms-ink); font-weight: 600; text-decoration: none; } .ttl:hover { text-decoration: underline; }
    .ref, .muted { color: var(--lawms-muted); font-size: 13px; } .gap { margin-inline-end: 6px; }
  `,
})
export class RecordReportsComponent {
  readonly item = input.required<ReportItemPick>();
  readonly canAdd = input(false);
  readonly reloadKey = input(0);
  private readonly api = inject(ReportsApi);
  private readonly store = inject(ReportsStore);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly viewport = inject(Viewport);
  protected readonly items = signal<ReportListItem[]>([]);

  constructor() {
    effect(() => {
      const id = this.item().id;
      this.reloadKey();
      untracked(() => void firstValueFrom(this.api.forWorkItem(id)).then((r) => this.items.set(r)).catch(() => this.items.set([])));
    });
  }

  protected open(reference: string): void {
    if (this.viewport.phone()) { void this.router.navigate(['/reports', reference]); return; }
    this.panel.open({ component: ReportDetailComponent, inputs: { reference, inPanel: true }, title: 'reports.panelTitle', fullPageUrl: ['/reports', reference] });
  }

  protected create(): void {
    this.panel.open({
      component: CreateReportComponent, inputs: { inPanel: true, workItem: this.item() }, title: 'reports.create.title', fullPageUrl: ['/reports/new'],
      onClose: () => this.store.notifyChanged(null),
    });
  }
}
