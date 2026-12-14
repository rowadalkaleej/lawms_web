import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';

/** Shows a temporary password once. It is never stored; closing the dialog drops it. */
@Component({
  selector: 'lawms-temp-password-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <h2 mat-dialog-title>{{ 'users.temp.title' | t }}</h2>
    <mat-dialog-content>
      <p>{{ 'users.temp.body' | t }}</p>
      <div class="pw"><code class="ltr" data-testid="temp-password">{{ data.password }}</code>
        <button mat-stroked-button type="button" (click)="copy()"><lawms-icon name="copy" [size]="18" class="gap" />{{ (copied() ? 'common.copied' : 'common.copy') | t }}</button>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-flat-button type="button" mat-dialog-close>{{ 'common.close' | t }}</button></mat-dialog-actions>
  `,
  styles: `
    p { margin: 0 0 14px; line-height: 1.7; }
    .pw { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; background: var(--lawms-bg); border-radius: 14px; padding: 12px 14px; }
    code { flex: 1; font-size: 18px; font-weight: 700; letter-spacing: 1px; color: var(--lawms-navy); user-select: all; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class TempPasswordDialogComponent {
  protected readonly data = inject<{ password: string }>(MAT_DIALOG_DATA);
  private readonly clipboard = inject(Clipboard);
  protected readonly copied = signal(false);
  protected copy(): void {
    this.copied.set(this.clipboard.copy(this.data.password));
  }
}
