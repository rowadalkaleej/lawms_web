import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AdminApi } from '../admin.api';
import { JobTitleListItem } from '../admin.models';
import { JobTitleDetailComponent } from './job-title-detail.component';
import { JobTitleFormData, JobTitleFormDialogComponent } from './job-title-form-dialog.component';

/** Job titles list (06-frontend §3.2): roles as chips, holder count, status, show inactive, drag reorder. */
@Component({
  selector: 'lawms-job-titles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkDropList, CdkDrag, CdkDragHandle, MatButtonModule, MatSlideToggleModule, MatTooltipModule, TranslatePipe, IconComponent, HasPermissionDirective],
  template: `
    <div class="lawms-page-head">
      <div><h1>{{ 'jobTitles.title' | t }}</h1><p>{{ 'jobTitles.subtitle' | t }}</p></div>
      <button *lawmsHasPermission="P.jobTitles.manage" mat-flat-button class="lawms-cta" type="button" (click)="create()" data-testid="new-job-title">
        <lawms-icon name="plus" [size]="18" class="gap" />{{ 'jobTitles.new' | t }}
      </button>
    </div>

    <section class="lawms-card table-card">
      <div class="toolbar">
        <label class="search">
          <lawms-icon name="search" [size]="18" />
          <span class="visually-hidden">{{ 'common.search' | t }}</span>
          <input type="search" [placeholder]="'jobTitles.searchPlaceholder' | t" [value]="query()" (input)="query.set($any($event.target).value)" />
        </label>
        <mat-slide-toggle [checked]="showInactive()" (change)="setShowInactive($event.checked)" data-testid="show-inactive">{{ 'jobTitles.showInactive' | t }}</mat-slide-toggle>
      </div>
      @if (error()) { <div class="lawms-alert error pad" role="alert"><span>{{ error() }}</span></div> }
      @if (canReorder() && !query()) { <p class="hint"><lawms-icon name="info" [size]="14" class="gap" />{{ 'jobTitles.reorderHint' | t }}</p> }
      <div class="scroll">
        <table>
          <thead><tr>
            @if (canReorder()) { <th scope="col" class="handle-col"><span class="visually-hidden">{{ 'jobTitles.order' | t }}</span></th> }
            <th scope="col">{{ 'jobTitles.colName' | t }}</th>
            <th scope="col">{{ 'jobTitles.colRoles' | t }}</th>
            <th scope="col">{{ 'jobTitles.colHolders' | t }}</th>
            <th scope="col">{{ 'users.colStatus' | t }}</th>
            <th scope="col"><span class="visually-hidden">{{ 'common.actions' | t }}</span></th>
          </tr></thead>
          <tbody cdkDropList [cdkDropListDisabled]="!canReorder() || !!query() || saving()" (cdkDropListDropped)="drop($event)">
            @for (t of visible(); track t.id) {
              <tr cdkDrag [cdkDragData]="t" data-testid="job-title-row" [class.selected]="panel.isOpen('id', t.id)" [class.off]="!t.isActive">
                @if (canReorder()) {
                  <td class="handle-col"><button type="button" class="handle" cdkDragHandle [attr.aria-label]="'jobTitles.dragHandle' | t: { name: name(t) }" [disabled]="!!query()"><lawms-icon name="more" [size]="16" /></button></td>
                }
                <td><a class="nm" [href]="'/admin/job-titles/' + t.id" (click)="openFromLink($event, t.id)">{{ name(t) }}</a><span class="code ltr">{{ t.code }}</span></td>
                <td><span class="chips">@for (r of t.roles; track r.id) { <span class="lawms-chip">{{ name(r) }}</span> } @empty { <span class="muted">–</span> }</span></td>
                <td>{{ t.holderCount }}</td>
                <td><span class="lawms-badge" [class]="t.isActive ? 'active' : 'inactive'"><span class="dot"></span>{{ (t.isActive ? 'users.status.active' : 'users.status.inactive') | t }}</span></td>
                <td class="end"><a mat-icon-button [href]="'/admin/job-titles/' + t.id" (click)="openFromLink($event, t.id)" [attr.aria-label]="('users.open' | t) + ' ' + name(t)"><lawms-icon name="edit" [size]="18" /></a></td>
              </tr>
            } @empty {
              @if (!loading()) { <tr><td [attr.colspan]="canReorder() ? 6 : 5" class="empty">{{ 'jobTitles.empty' | t }}</td></tr> }
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styleUrl: './job-titles.component.scss',
})
export class JobTitlesComponent {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly store = inject(AuthStore);
  protected readonly panel = inject(SidePanel);
  protected readonly language = inject(LanguageService);
  protected readonly P = P;

  protected readonly titles = signal<JobTitleListItem[]>([]);
  protected readonly showInactive = signal(false);
  protected readonly query = signal('');
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly canReorder = computed(() => this.store.has(P.jobTitles.manage));
  protected readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.titles().filter((t) => !q || t.nameEn.toLowerCase().includes(q) || t.nameAr.includes(q) || t.code.includes(q));
  });

  constructor() {
    queueMicrotask(() => void this.load());
  }

  protected name(x: { nameAr: string; nameEn: string }): string { return this.language.pick(x.nameAr, x.nameEn); }

  protected setShowInactive(on: boolean): void {
    this.showInactive.set(on);
    void this.load();
  }

  protected openFromLink(e: MouseEvent, id: string): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.open(id);
  }

  protected open(id: string): void {
    this.panel.open({
      component: JobTitleDetailComponent,
      inputs: { id, inPanel: true },
      title: 'jobTitles.detail.panelTitle',
      fullPageUrl: ['/admin/job-titles', id],
      onClose: () => void this.load(),
    });
  }

  protected async create(): Promise<void> {
    const ref = this.dialog.open<JobTitleFormDialogComponent, JobTitleFormData, string>(JobTitleFormDialogComponent, {
      data: { canSetRoles: this.store.hasAll([P.roles.assignToUser, P.roles.removeFromUser]) }, width: '640px', maxWidth: '96vw',
    });
    const id = await firstValueFrom(ref.afterClosed());
    if (!id) return;
    this.snack.open(this.language.t('jobTitles.created'), undefined, { duration: 3000 });
    await this.load();
    this.open(id);
  }

  /** The API wants every title in the new order, inactive ones included; the list shows all only with "show inactive". */
  protected async drop(e: CdkDragDrop<unknown>): Promise<void> {
    if (e.previousIndex === e.currentIndex) return;
    const before = this.titles();
    const next = [...before];
    moveItemInArray(next, e.previousIndex, e.currentIndex);
    this.titles.set(next);
    this.saving.set(true);
    try {
      const all = this.showInactive() ? next : await this.mergeWithInactive(next);
      await firstValueFrom(this.api.reorderJobTitles(all.map((t) => t.id)));
    } catch (err) {
      this.titles.set(before);
      this.snack.open(errorMessage(this.language, err), undefined, { duration: 6000 });
    } finally {
      this.saving.set(false);
    }
  }

  /** Keeps inactive titles where they were relative to the active ones. */
  private async mergeWithInactive(activeOrder: JobTitleListItem[]): Promise<JobTitleListItem[]> {
    const all = await firstValueFrom(this.api.jobTitles(true));
    const queue = [...activeOrder];
    return all.map((t) => (t.isActive ? queue.shift()! : t));
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.titles.set(await firstValueFrom(this.api.jobTitles(this.showInactive())));
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.loading.set(false);
    }
  }
}
