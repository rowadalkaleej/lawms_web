import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../../core/http/api-base-url';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PersonPickerComponent } from '../../shared/person-picker/person-picker.component';
import { UserReference } from '../admin/admin.models';
import { PersonOption } from '../work-items/data/work-item.models';
import { personName } from '../work-items/shared/chips';

export type HandoverKind = 'work_item' | 'report' | 'correspondence' | 'document';
/** A restricted record whose owner, author or responsible person left, or a document that nobody assigned can open. The API never sends its title. */
export interface HandoverRow { kind: HandoverKind; reference: string; leftBy: UserReference | null; }

/** Who can take over each kind (the server checks it again). Being named is enough to read a document, so any active person can. */
const NEEDS: Record<HandoverKind, string | null> = { work_item: 'work_items.read', report: 'reports.create', correspondence: 'correspondence.create', document: null };

/** New owner and reason, for a record that the caller can't open. */
@Component({
  selector: 'lawms-handover-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, TranslatePipe, PersonPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'handovers.dialogTitle' | t }} <bdi class="ltr">{{ row.reference }}</bdi></h2>
    <mat-dialog-content><div class="col">
      <p class="hint">{{ 'handovers.dialogBody' | t }}</p>
      <lawms-wi-person-picker [max]="1" label="handovers.newOwner" [permission]="permission" [(selected)]="picked" testId="handover-owner" />
      <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ 'workItems.fields.reason' | t }}</mat-label>
        <textarea matInput rows="2" maxlength="1000" [ngModel]="reason()" (ngModelChange)="reason.set($event)" data-testid="handover-reason"></textarea></mat-form-field>
      @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    </div></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      <button mat-flat-button type="button" [disabled]="busy() || !picked().length || reason().trim().length < 3" (click)="ok()" data-testid="handover-save">{{ 'handovers.action' | t }}</button>
    </mat-dialog-actions>`,
  styles: `.col { display: flex; flex-direction: column; gap: 12px; padding-top: 4px; } .hint { color: var(--lawms-muted); font-size: 13.5px; margin: 0; line-height: 1.7; }`,
})
export class HandoverDialogComponent {
  protected readonly row = inject<HandoverRow>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<HandoverDialogComponent>);
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly language = inject(LanguageService);
  protected readonly permission = NEEDS[this.row.kind];
  protected readonly picked = signal<PersonOption[]>([]);
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async ok(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.http.post<void>(`${this.base}/handovers`, { reference: this.row.reference, newOwnerId: this.picked()[0].user.id, reason: this.reason().trim() }));
      this.ref.close(true);
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Restricted records with no active owner (feature 10, 09 §5): kind, reference and who left. Nothing here opens a record. */
@Component({
  selector: 'lawms-handovers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe],
  template: `
    <div class="lawms-page-head"><div><h1>{{ 'nav.handovers' | t }}</h1><p>{{ 'handovers.subtitle' | t }}</p></div></div>
    @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @if (rows(); as list) {
      <section class="lawms-card box">
        <ul data-testid="handover-list">
          @for (r of list; track r.reference) {
            <li data-testid="handover-row"><strong class="ltr">{{ r.reference }}</strong><span>{{ 'handovers.kind.' + r.kind | t }}</span>
              <span class="muted grow">{{ 'handovers.left' | t: { name: name(r.leftBy) } }}</span>
              <button mat-stroked-button type="button" (click)="open(r)" data-testid="handover-open">{{ 'handovers.action' | t }}</button></li>
          } @empty { <li class="muted" data-testid="handover-empty">{{ 'handovers.empty' | t }}</li> }
        </ul>
      </section>
    } @else if (!error()) { <p class="muted">{{ 'common.loading' | t }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; }
    .box { padding: 6px 20px; } ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 0; border-bottom: 1px solid var(--lawms-line); font-size: 14.5px; } li:last-child { border-bottom: 0; }
    .grow { flex: 1; min-width: 160px; } .muted { color: var(--lawms-muted); }
  `,
})
export class HandoversComponent {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly language = inject(LanguageService);
  protected readonly rows = signal<HandoverRow[] | null>(null);
  protected readonly error = signal('');

  constructor() { void this.load(); }

  protected name(u: UserReference | null): string { return personName(this.language, u); }

  protected open(row: HandoverRow): void {
    this.dialog.open(HandoverDialogComponent, { data: row, width: '520px', maxWidth: '96vw' }).afterClosed().subscribe((ok) => {
      if (!ok) return;
      this.snack.open(this.language.t('handovers.done', { reference: row.reference }), undefined, { duration: 5000 });
      void this.load();
    });
  }

  private async load(): Promise<void> {
    try {
      this.rows.set(await firstValueFrom(this.http.get<HandoverRow[]>(`${this.base}/handovers`)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
