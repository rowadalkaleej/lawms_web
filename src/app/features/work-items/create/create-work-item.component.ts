import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage, fieldErrors } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { Viewport } from '../../../layout/viewport';
import { WorkItemsApi } from '../data/work-items.api';
import { WorkItemsStore } from '../data/work-items.store';
import { WorkItemDetailComponent } from '../detail/work-item-detail.component';
import { WorkItemFormComponent, WorkItemFormValue } from './work-item-form.component';

/**
 * "New work item" (design row 4 A): in the side panel on desktop and tablets, and as its own page
 * (`/work-items/new`) on phones or when the panel is opened as a full page.
 */
@Component({
  selector: 'lawms-wi-create',
  host: { '[class.in-panel]': 'inPanel()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink, TranslatePipe, IconComponent, WorkItemFormComponent],
  template: `
    @if (!inPanel()) {
      <a class="back" routerLink="/work-items"><lawms-icon name="arrow" [size]="15" class="flip" />{{ 'workItems.title' | t }}</a>
      <h1>{{ 'workItems.create.title' | t }}</h1>
    }
    <div class="body" [class.lawms-card]="!inPanel()">
      <lawms-wi-form mode="create" [errors]="errors()" (value)="value.set($event)" />
      @if (error()) { <div class="lawms-alert error" role="alert" data-testid="create-error">{{ error() }}</div> }
    </div>
    <div class="foot">
      <button mat-button type="button" (click)="cancel()">{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" [disabled]="!valid() || busy()" (click)="save()" data-testid="create-save">
        <lawms-icon name="check" [size]="16" class="gap" />{{ 'workItems.create.save' | t }}
      </button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    :host(:not(.in-panel)) { max-width: 760px; }
    :host(.in-panel) { min-height: 100%; }
    h1 { margin: 0; font-size: 26px; color: var(--lawms-navy); }
    .back { display: inline-flex; gap: 6px; align-items: center; font-size: 14px; }
    .flip { transform: scaleX(-1); }
    :host-context([dir='ltr']) .flip { transform: none; }
    .body { padding: 4px 0; }
    .body.lawms-card { padding: 20px; }
    .foot { position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: 10px; padding: 12px 0; background: #fff; border-top: 1px solid var(--lawms-line); margin-top: auto; }
    :host(:not(.in-panel)) .foot { background: transparent; border: 0; }
    .gap { margin-inline-end: 6px; }
    .lawms-alert { margin-top: 12px; }
  `,
})
export class CreateWorkItemComponent {
  readonly inPanel = input(false);
  private readonly api = inject(WorkItemsApi);
  private readonly store = inject(WorkItemsStore);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly viewport = inject(Viewport);
  private readonly language = inject(LanguageService);
  protected readonly value = signal<WorkItemFormValue | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly errors = signal<Record<string, string>>({});

  protected valid(): boolean {
    const v = this.value();
    return !!v && v.title.trim().length >= 3 && !!v.categoryId && !!v.owner && !!v.startDate && !!v.dueDate && v.dueDate >= v.startDate
      && (v.onlyMe || !v.alone);
  }

  protected cancel(): void {
    if (this.inPanel()) this.panel.close();
    else void this.router.navigate(['/work-items']);
  }

  protected async save(): Promise<void> {
    const v = this.value();
    if (!v || !v.owner) return;
    this.busy.set(true);
    this.error.set('');
    this.errors.set({});
    try {
      const r = await firstValueFrom(this.api.create({
        title: v.title.trim(), description: v.description?.trim() || null, categoryId: v.categoryId, ownerId: v.owner.user.id,
        memberIds: v.members.map((p) => p.user.id), viewerIds: v.confidentiality === 'internal' ? [] : v.viewers.map((p) => p.user.id),
        priority: v.priority, confidentiality: v.confidentiality, startDate: v.startDate, dueDate: v.dueDate, onlyMe: v.onlyMe,
      }));
      this.store.notifyChanged(r.reference);
      const warn = r.warnings.map((w) => this.language.t(`workItems.warnings.${w}`)).join(' ');
      this.snack.open(`${this.language.t('workItems.create.done', { reference: r.reference })}${warn ? ` ${warn}` : ''}`, undefined, { duration: 6000 });
      if (this.inPanel() && !this.viewport.phone()) {
        this.panel.open({ component: WorkItemDetailComponent, inputs: { reference: r.reference, inPanel: true }, title: 'workItems.detail.panelTitle', fullPageUrl: ['/work-items', r.reference] });
      } else {
        void this.router.navigate(['/work-items', r.reference], { replaceUrl: true });
      }
    } catch (e) {
      this.errors.set(fieldErrors(e));
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }
}
