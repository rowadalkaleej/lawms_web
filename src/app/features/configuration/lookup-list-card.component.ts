import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/i18n/error-message';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LookupItem, LookupListMeta, LookupsApi } from '../../core/lookups/lookups.api';
import { IconComponent } from '../../core/ui/icon.component';
import { LookupItemDialogComponent, LookupItemDialogData } from './lookup-item-dialog.component';

/** One configuration list as a card: add, rename, colour, drag reorder, activate / deactivate (06-frontend §3.4). */
@Component({
  selector: 'lawms-lookup-list-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkDropList, CdkDrag, CdkDragHandle, MatButtonModule, MatTooltipModule, TranslatePipe, IconComponent],
  template: `
    <section class="lawms-card card" [attr.data-list]="meta().key">
      <header>
        <div><h2>{{ language.pick(meta().nameAr, meta().nameEn) }}</h2>
          <span class="muted">{{ 'configuration.counts' | t: { active: activeCount(), total: items().length } }}</span></div>
        <button mat-stroked-button type="button" (click)="add()" data-testid="lv-add"><lawms-icon name="plus" [size]="16" class="gap" />{{ 'configuration.add' | t }}</button>
      </header>
      @if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
      <ul cdkDropList [cdkDropListDisabled]="busy()" (cdkDropListDropped)="drop($event)">
        @for (i of shown(); track i.id) {
          <li cdkDrag [class.off]="!i.isActive" data-testid="lv-row">
            <button type="button" class="handle" cdkDragHandle [attr.aria-label]="'jobTitles.dragHandle' | t: { name: label(i) }"><lawms-icon name="more" [size]="14" /></button>
            <span class="dot" [style.background]="i.color || 'transparent'" [class.empty]="!i.color"></span>
            <span class="nm"><span>{{ label(i) }}</span><span class="code ltr">{{ i.code }}</span></span>
            @if (!i.isActive) { <span class="lawms-badge inactive"><span class="dot2"></span>{{ 'users.status.inactive' | t }}</span> }
            <span class="acts">
              <button mat-icon-button type="button" (click)="edit(i)" [attr.aria-label]="('common.edit' | t) + ' ' + label(i)"><lawms-icon name="edit" [size]="16" /></button>
              <button mat-icon-button type="button" (click)="toggle(i)" [disabled]="busy()" [matTooltip]="(i.isActive ? 'configuration.deactivate' : 'configuration.activate') | t"
                [attr.aria-label]="((i.isActive ? 'configuration.deactivate' : 'configuration.activate') | t) + ' ' + label(i)" data-testid="lv-toggle">
                <lawms-icon [name]="i.isActive ? 'ban' : 'check'" [size]="16" />
              </button>
            </span>
          </li>
        } @empty {
          <li class="empty">{{ 'configuration.emptyList' | t }}</li>
        }
      </ul>
    </section>
  `,
  styles: `
    .card { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; height: 100%; box-sizing: border-box; }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    h2 { margin: 0; font-size: 17px; color: var(--lawms-navy); }
    .muted { color: var(--lawms-muted); font-size: 13px; }
    .gap { margin-inline-end: 6px; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
    li { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 12px; background: #fff; }
    li:hover { background: #f8fafe; }
    li.off .nm > span:first-child { color: var(--lawms-muted); text-decoration: line-through; }
    .handle { border: 0; background: transparent; cursor: grab; color: var(--lawms-muted); padding: 4px; display: inline-flex; border-radius: 8px; }
    .dot { width: 12px; height: 12px; border-radius: 4px; flex: 0 0 12px; }
    .dot.empty { border: 1px dashed var(--lawms-line); }
    .nm { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: 14px; }
    .code { font-size: 11.5px; color: var(--lawms-muted); }
    .lawms-badge { font-size: 12px; padding: 1px 8px; }
    .dot2 { display: none; }
    .acts { display: inline-flex; }
    .empty { color: var(--lawms-muted); justify-content: center; padding: 14px; }
    .cdk-drag-preview { box-shadow: var(--lawms-shadow); }
    .cdk-drag-placeholder { opacity: 0.35; }
  `,
})
export class LookupListCardComponent {
  readonly meta = input.required<LookupListMeta>();
  readonly showInactive = input(false);
  /** Emitted after any change, so the app's lookups store can revalidate. */
  readonly changed = output<void>();

  private readonly api = inject(LookupsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly language = inject(LanguageService);
  protected readonly items = signal<LookupItem[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly activeCount = computed(() => this.items().filter((i) => i.isActive).length);
  protected readonly shown = computed(() => (this.showInactive() ? this.items() : this.items().filter((i) => i.isActive)));

  constructor() {
    queueMicrotask(() => void this.load());
  }

  protected label(i: LookupItem): string { return this.language.pick(i.nameAr, i.nameEn); }

  protected async add(): Promise<void> { await this.openDialog(); }
  protected async edit(i: LookupItem): Promise<void> { await this.openDialog(i); }

  protected async toggle(i: LookupItem): Promise<void> {
    await this.run(() => this.api.setActive(this.meta().key, i.id, !i.isActive)).catch(() => undefined);
  }

  /** The API wants the whole list in order; hidden inactive values keep their place after the shown ones move. */
  protected async drop(e: CdkDragDrop<unknown>): Promise<void> {
    if (e.previousIndex === e.currentIndex) return;
    const shown = [...this.shown()];
    moveItemInArray(shown, e.previousIndex, e.currentIndex);
    const queue = [...shown];
    const all = this.showInactive() ? shown : this.items().map((i) => (i.isActive ? queue.shift()! : i));
    const before = this.items();
    this.items.set(all);
    try {
      await this.run(() => this.api.reorder(this.meta().key, all.map((i) => i.id)));
    } catch {
      this.items.set(before);
    }
  }

  private async openDialog(item?: LookupItem): Promise<void> {
    const data: LookupItemDialogData = { listKey: this.meta().key, listName: this.language.pick(this.meta().nameAr, this.meta().nameEn), item };
    const ref = this.dialog.open<LookupItemDialogComponent, LookupItemDialogData, boolean>(LookupItemDialogComponent, { data, width: '560px', maxWidth: '96vw' });
    if (await firstValueFrom(ref.afterClosed())) {
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
      await this.load();
      this.changed.emit();
    }
  }

  private async run(action: () => ReturnType<LookupsApi['reorder']>): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(action());
      await this.load();
      this.changed.emit();
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
      throw e;
    } finally {
      this.busy.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      this.items.set(await firstValueFrom(this.api.list(this.meta().key)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
