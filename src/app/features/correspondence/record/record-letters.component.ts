import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { CHIPS } from '../../work-items/shared/chips';
import { RegisterLetterComponent } from '../create/register-letter.component';
import { CorrespondenceApi } from '../data/correspondence.api';
import { LetterListItem } from '../data/correspondence.models';
import { CorrespondenceStore } from '../data/correspondence.store';
import { LetterDetailComponent } from '../detail/letter-detail.component';
import { LETTER_CHIPS } from '../shared/letter-chips';

/** "Correspondence" on a work item or task (06-frontend §2): its letters and "Register letter" when that is allowed. */
@Component({
  selector: 'lawms-record-letters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslatePipe, IconComponent, ...CHIPS, ...LETTER_CHIPS],
  template: `
    <ul class="list" data-testid="record-letters">
      @for (l of items(); track l.id) {
        <li><a [href]="'/correspondence/' + l.reference" (click)="$event.preventDefault(); open(l.reference)" class="ttl">@if (l.isReply) { <span class="rep" [title]="'correspondence.isReply' | t"><lawms-icon name="undo" [size]="13" /></span> }{{ l.subject }}</a>
          <span class="ref ltr">{{ l.reference }}</span><lawms-letter-type [type]="l.type" [direction]="l.direction" /><lawms-letter-status [status]="l.status" />
          @if (l.replyDueDate) { <lawms-wi-due [date]="l.replyDueDate" [overdue]="l.overdue" /> }</li>
      } @empty { <li class="muted">{{ 'correspondence.record.empty' | t }}</li> }
    </ul>
    @if (canAdd()) { <button mat-button type="button" (click)="create()" data-testid="record-new-letter"><lawms-icon name="plus" [size]="15" class="gap" />{{ 'correspondence.new' | t }}</button> }
  `,
  styles: `
    .list { list-style: none; margin: 0; padding: 0; }
    li { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 8px 0; border-bottom: 1px solid var(--lawms-line); font-size: 14px; }
    li:last-child { border-bottom: 0; }
    .ttl { flex: 1 1 200px; min-width: 0; color: var(--lawms-ink); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; } .ttl:hover { text-decoration: underline; }
    .rep { color: var(--lawms-sky); margin-inline-end: 4px; }
    .ref, .muted { color: var(--lawms-muted); font-size: 13px; } .gap { margin-inline-end: 6px; }
  `,
})
export class RecordLettersComponent {
  readonly kind = input.required<'work_item' | 'task'>();
  readonly recordId = input.required<string>();
  readonly reference = input.required<string>();
  readonly canAdd = input(false);
  readonly reloadKey = input(0);
  private readonly api = inject(CorrespondenceApi);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly viewport = inject(Viewport);
  protected readonly items = signal<LetterListItem[]>([]);

  constructor() {
    effect(() => { this.kind(); this.recordId(); this.reloadKey(); untracked(() => void this.load()); });
    inject(CorrespondenceStore).changed$.pipe(takeUntilDestroyed()).subscribe(() => void this.load());
  }

  protected open(reference: string): void {
    if (this.viewport.phone()) { void this.router.navigate(['/correspondence', reference]); return; }
    this.panel.open({ component: LetterDetailComponent, inputs: { reference, inPanel: true }, title: 'correspondence.panelTitle', fullPageUrl: ['/correspondence', reference] });
  }

  protected create(): void {
    const from = this.kind() === 'task' ? { task: this.reference() } : { workItem: this.reference() };
    if (this.viewport.phone()) { void this.router.navigate(['/correspondence/new'], { queryParams: from }); return; }
    this.panel.open({ component: RegisterLetterComponent, inputs: { inPanel: true, ...from }, title: 'correspondence.create.title', fullPageUrl: ['/correspondence/new'], fullPageQuery: from });
  }

  private async load(): Promise<void> {
    const id = this.recordId();
    const list = await firstValueFrom(this.kind() === 'task' ? this.api.forTask(id) : this.api.forWorkItem(id)).catch(() => []);
    if (id === this.recordId()) this.items.set(list);
  }
}
