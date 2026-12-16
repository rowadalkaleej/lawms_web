import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { DownloadedFile, saveFile } from '../data/kpi.api';

/**
 * Export menu (row 17 A, X6): Excel from the page's own endpoint (`?format=xlsx`, same numbers as the screen),
 * PDF through the browser's print dialog (print layout), and the performance summary where it applies (X14).
 */
@Component({
  selector: 'lawms-kpi-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatMenuModule, IconComponent],
  template: `
    <button mat-stroked-button type="button" [matMenuTriggerFor]="m" [disabled]="busy()" data-testid="kpi-export"><lawms-icon name="download" [size]="16" class="gap" />{{ language.t('kpi.export.button') }}</button>
    <mat-menu #m="matMenu" xPosition="before">
      @if (excel()) {
        <button mat-menu-item type="button" (click)="downloadExcel()" data-testid="kpi-export-xlsx"><lawms-icon name="file" [size]="16" class="gap" />
          <span class="it"><span>{{ language.t('kpi.export.excel') }}</span><small>{{ language.t('kpi.export.excelHint') }}</small></span></button>
      }
      <button mat-menu-item type="button" (click)="print()" data-testid="kpi-export-print"><lawms-icon name="report" [size]="16" class="gap" />
        <span class="it"><span>{{ language.t('kpi.export.pdf') }}</span><small>{{ language.t('kpi.export.pdfHint') }}</small></span></button>
      @if (summary()) {
        <button mat-menu-item type="button" (click)="summaryRequested.emit()" data-testid="kpi-export-summary"><lawms-icon name="download" [size]="16" class="gap" />
          <span class="it"><span>{{ language.t('kpi.export.summary') }}</span><small>{{ language.t('kpi.export.summaryHint') }}</small></span></button>
      }
    </mat-menu>
  `,
  styles: `
    .gap { margin-inline-end: 6px; }
    .it { display: inline-flex; flex-direction: column; line-height: 1.3; }
    .it small { color: var(--lawms-muted); font-size: 12px; }
  `,
})
export class ExportMenuComponent {
  readonly excel = input<(() => Observable<DownloadedFile>) | null>(null);
  readonly summary = input(false);
  readonly summaryRequested = output<void>();
  protected readonly language = inject(LanguageService);
  private readonly snack = inject(MatSnackBar);
  protected readonly busy = signal(false);

  protected async downloadExcel(): Promise<void> {
    const make = this.excel();
    if (!make) return;
    this.busy.set(true);
    try {
      saveFile(await firstValueFrom(make()));
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected print(): void { window.print(); }
}
