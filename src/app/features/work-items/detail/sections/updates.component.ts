import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../../core/i18n/error-message';
import { LanguageService } from '../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../../core/ui/icon.component';
import { formatRelative } from '../../../../core/util/format';
import { AvatarComponent } from '../../../../shared/avatar/avatar.component';
import { WorkItemsApi } from '../../data/work-items.api';
import { SectionSource } from '../../shared/section-source';
import { UPDATE_KINDS, UpdateItem, UpdateKind } from '../../data/work-item.models';
import { personName } from '../../shared/chips';

/** Progress updates, obstacles and delay reasons: composer + list, newest first (design row 3 A, "Updates" tab). */
@Component({
  selector: 'lawms-wi-updates',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, TranslatePipe, IconComponent, AvatarComponent],
  template: `
    @if (canPost()) {
      <div class="composer">
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="kind">
            <mat-label>{{ 'workItems.updates.kind' | t }}</mat-label>
            <mat-select [ngModel]="kind()" (ngModelChange)="kind.set($event)" data-testid="update-kind">
              @for (k of KINDS; track k) { <mat-option [value]="k">{{ 'workItems.updateKind.' + k | t }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="text">
            <mat-label>{{ 'workItems.updates.new' | t }}</mat-label>
            <textarea matInput rows="2" maxlength="2000" [ngModel]="body()" (ngModelChange)="body.set($event)" [placeholder]="'workItems.updates.placeholder' | t" data-testid="update-body"></textarea>
          </mat-form-field>
        </div>
        <div class="actions">
          @if (error()) { <span class="err" role="alert">{{ error() }}</span> }
          <button mat-flat-button type="button" [disabled]="busy() || body().trim().length < 1" (click)="post()" data-testid="update-post"><lawms-icon name="send" [size]="16" class="gap" />{{ 'workItems.updates.post' | t }}</button>
        </div>
      </div>
    }
    <ul class="list">
      @for (u of items(); track u.id) {
        <li data-testid="update-row">
          <lawms-avatar [userId]="u.author?.id" [name]="name(u)" [gender]="u.author?.gender" [photoVersion]="u.author?.photoVersion" [size]="34" [decorative]="true" />
          <div class="b">
            <div class="h"><strong>{{ name(u) }}</strong><span class="wi-chip" [class]="'uk-' + u.kind">{{ 'workItems.updateKind.' + u.kind | t }}</span><span class="when">{{ when(u.createdAt) }}</span></div>
            <p>{{ u.body }}</p>
          </div>
        </li>
      } @empty {
        @if (!loading()) { <li class="empty">{{ 'workItems.updates.empty' | t }}</li> }
      }
    </ul>
    @if (total() > items().length) { <button mat-button type="button" (click)="more()">{{ 'workItems.loadMore' | t }}</button> }
  `,
  styles: `
    :host { display: block; }
    .composer { display: flex; flex-direction: column; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--lawms-line); margin-bottom: 4px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; }
    .kind { flex: 0 0 170px; } .text { flex: 1 1 260px; }
    .actions { display: flex; justify-content: flex-end; align-items: center; gap: 10px; }
    .err { color: var(--lawms-red-text); font-size: 13.5px; }
    .gap { margin-inline-end: 6px; }
    .list { list-style: none; margin: 0; padding: 0; }
    .list li { display: flex; gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--lawms-line); }
    .b { flex: 1; min-width: 0; }
    .h { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .when { margin-inline-start: auto; font-size: 12.5px; color: var(--lawms-muted); }
    p { margin: 4px 0 0; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
    .empty { color: var(--lawms-muted); padding: 18px 0; justify-content: center; }
    .uk-update { background: var(--lawms-tint); color: var(--lawms-navy); }
    .uk-obstacle { background: #feebdb; color: var(--lawms-orange-text); }
    .uk-delay { background: #fdecec; color: var(--lawms-red-text); }
  `,
})
export class UpdatesComponent {
  readonly itemId = input.required<string>();
  readonly canPost = input(false);
  /** Bumped by the parent to reload (after an update was posted elsewhere). */
  readonly reloadKey = input(0);
  readonly posted = output<void>();

  /** Work item by default; tasks pass their own client (feature 06). */
  readonly source = input<SectionSource | null>(null);
  private readonly workItems = inject(WorkItemsApi);
  private get api(): SectionSource { return this.source() ?? this.workItems; }
  private readonly language = inject(LanguageService);
  protected readonly KINDS = UPDATE_KINDS;
  protected readonly items = signal<UpdateItem[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly kind = signal<UpdateKind>('update');
  protected readonly body = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private page = 1;

  constructor() {
    effect(() => { this.itemId(); this.reloadKey(); untracked(() => void this.load(1)); });
  }

  protected name(u: UpdateItem): string { return personName(this.language, u.author); }
  protected when(at: string): string { return formatRelative(at, this.language.lang()); }

  protected async post(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const u = await firstValueFrom(this.api.postUpdate(this.itemId(), this.kind(), this.body().trim()));
      this.items.update((l) => [u, ...l]);
      this.total.update((t) => t + 1);
      this.body.set('');
      this.posted.emit();
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    } finally {
      this.busy.set(false);
    }
  }

  protected more(): void { void this.load(this.page + 1); }

  private async load(page: number): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.updates(this.itemId(), page, 20));
      this.page = page;
      this.items.update((l) => (page === 1 ? r.items : [...l, ...r.items]));
      this.total.set(r.totalCount);
    } catch {
      /* the detail shows the error */
    } finally {
      this.loading.set(false);
    }
  }
}
