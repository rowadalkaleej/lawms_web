import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, map } from 'rxjs';
import { AuthStore } from '../../../core/auth/auth.store';
import { P } from '../../../core/auth/permissions';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';
import { formatShortDate } from '../../../core/util/format';
import { SidePanel } from '../../../layout/side-panel/side-panel.service';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';
import { TaskDetailComponent } from '../../tasks/detail/task-detail.component';
import { KpiApi } from '../data/kpi.api';
import { PersonCapacity, PersonWorkload, WorkloadTask } from '../data/kpi.models';
import { KpiAwayComponent, LoadBarComponent, LoadChipComponent } from '../shared/kpi-chips';
import { RedistributeComponent } from './redistribute.component';

type Tab = 'tasks' | 'onHold' | 'items' | 'reviews';

/** One person's workload (design row 3 A): counts header + tabbed lists; capacity editor (X2) and redistribute (row 4 A) for managers. */
@Component({
  selector: 'lawms-person-workload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, RouterLink, IconComponent, AvatarComponent, LoadBarComponent, LoadChipComponent, KpiAwayComponent],
  template: `
    @if (data(); as d) {
      <header class="head" [class.page]="!inPanel()">
        @if (!inPanel()) { <a class="back" routerLink="/workload"><lawms-icon name="arrow" [size]="15" class="flip" />{{ t('workload.title') }}</a> }
        <div class="who">
          <lawms-avatar [userId]="d.summary.person.user.id" [name]="name()" [gender]="d.summary.person.user.gender" [photoVersion]="d.summary.person.user.photoVersion" [size]="48" [decorative]="true" />
          <div class="nm">@if (inPanel()) { <h3>{{ name() }}</h3> } @else { <h1>{{ name() }}</h1> }
            <small>{{ language.pick(d.summary.person.jobTitleAr, d.summary.person.jobTitleEn) }}</small></div>
          @if (!d.summary.person.available) { <lawms-kpi-away [until]="d.summary.person.awayUntil" /> }
        </div>
        <div class="load">
          <lawms-load-bar [counts]="d.summary.openTasks" [capacity]="d.summary.capacity" [width]="220" />
          <lawms-load-chip [level]="d.summary.loadLevel" [percent]="d.summary.loadPercent" />
          <span class="pts" data-testid="pw-points"><strong>{{ d.summary.loadPoints }}</strong> / {{ d.summary.capacity }}</span>
        </div>
        <div class="acts">
          @if (canRedistribute()) { <button mat-flat-button class="lawms-cta" type="button" (click)="redistribute()" data-testid="pw-redistribute"><lawms-icon name="transfer" [size]="16" class="gap" />{{ t('workload.redistribute') }}</button> }
          @if (canCapacity) { <button mat-stroked-button type="button" (click)="toggleCapacity()" data-testid="pw-capacity"><lawms-icon name="sliders" [size]="16" class="gap" />{{ t('workload.capacity.button') }}</button> }
        </div>
      </header>
      @if (editCapacity()) {
        <section class="capbox" data-testid="pw-capacity-form">
          <p class="muted">{{ capacity() ? t('workload.capacity.custom', { n: capacity()!.capacityPoints, shared: capacity()!.sharedCapacity }) : t('workload.capacity.shared', { n: d.summary.capacity }) }}</p>
          <div class="row3">
            <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ t('workload.capacity.points') }}</mat-label>
              <input matInput type="number" min="0" max="200" [ngModel]="capPoints()" (ngModelChange)="capPoints.set($event)" data-testid="cap-points" /></mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ t('workload.capacity.until') }}</mat-label>
              <input matInput type="date" [ngModel]="capUntil()" (ngModelChange)="capUntil.set($event)" data-testid="cap-until" /></mat-form-field>
          </div>
          <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>{{ t('workload.capacity.reason') }}</mat-label>
            <input matInput maxlength="300" [ngModel]="capReason()" (ngModelChange)="capReason.set($event)" data-testid="cap-reason" /></mat-form-field>
          <div class="foot">
            @if (capacity()) { <button mat-button type="button" (click)="clearCapacity()" [disabled]="busy()" data-testid="cap-clear">{{ t('workload.capacity.clear') }}</button> }
            <button mat-flat-button type="button" (click)="saveCapacity()" [disabled]="busy() || capReason().trim().length < 3 || capPoints() === null" data-testid="cap-save">{{ t('common.save') }}</button>
          </div>
        </section>
      }
      <div class="counts">
        @for (c of counts(); track c.key) { <div class="cnt" [class]="'cnt k-' + c.key"><strong>{{ c.value }}</strong><span>{{ t('workload.count.' + c.key) }}</span></div> }
      </div>
      <nav class="tabs" role="tablist">
        @for (x of tabs; track x) {
          <button type="button" role="tab" [class.on]="tab() === x" [attr.aria-selected]="tab() === x" (click)="tab.set(x)" [attr.data-testid]="'pw-tab-' + x">{{ t('workload.tab.' + x) }} <span class="n">{{ tabCount(x) }}</span></button>
        }
      </nav>
      <ul class="list" data-testid="pw-list">
        @switch (tab()) {
          @case ('tasks') { @for (x of d.openTasks; track x.id) { <ng-container *ngTemplateOutlet="taskRow; context: { $implicit: x }" /> } @empty { <li class="muted">{{ t('workload.none') }}</li> } }
          @case ('onHold') { @for (x of d.onHold; track x.id) { <ng-container *ngTemplateOutlet="taskRow; context: { $implicit: x }" /> } @empty { <li class="muted">{{ t('workload.none') }}</li> } }
          @case ('items') {
            @for (i of d.ownedItems; track i.id) {
              <li><a class="row" [routerLink]="['/work-items', i.reference]"><span class="tt"><strong>{{ i.title }}</strong><small class="ltr">{{ i.reference }}</small></span><span class="due">{{ day(i.dueDate) }}</span></a></li>
            } @empty { <li class="muted">{{ t('workload.none') }}</li> }
          }
          @case ('reviews') {
            @for (r of d.reviews; track r.reference) {
              <li><a class="row" [routerLink]="r.link"><span class="tt"><strong>{{ language.pick(r.titleAr, r.titleEn) }}</strong><small class="ltr">{{ r.reference }}</small></span><span class="due">{{ day(r.openedAtUtc) }}</span></a></li>
            } @empty { <li class="muted">{{ t('workload.none') }}</li> }
          }
        }
      </ul>
      <ng-template #taskRow let-x>
        <li><button type="button" class="row" (click)="openTask(x)" data-testid="pw-task"><span class="tt"><strong>{{ x.title }}</strong>
          <small><span class="ltr">{{ x.reference }}</span> · {{ t('tasks.complexity.' + x.complexity) }}</small></span>
          <span class="due" [class.red]="x.overdue">{{ x.dueDate ? day(x.dueDate) : t('tasks.noDueDate') }}</span></button></li>
      </ng-template>
    } @else if (error()) { <div class="lawms-alert error" role="alert"><span>{{ error() }}</span></div> }
    @else { <p class="muted">{{ t('common.loading') }}</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 14px; }
    .head { display: flex; flex-direction: column; gap: 12px; }
    .head.page { background: #fff; border-radius: 24px; padding: 18px 20px; }
    .back { display: inline-flex; gap: 6px; align-items: center; color: var(--lawms-navy); text-decoration: none; font-size: 14px; }
    .flip { transform: scaleX(-1); } :host-context([dir=ltr]) .flip { transform: none; }
    .who { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .nm { display: flex; flex-direction: column; }
    .nm h3, .nm h1 { margin: 0; font-size: 19px; color: #1d2433; } .nm h1 { font-size: 24px; }
    .nm small { color: var(--lawms-muted); }
    .load { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .pts { font-size: 14px; color: var(--lawms-muted); } .pts strong { color: #1d2433; font-size: 17px; }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; }
    .gap { margin-inline-end: 6px; }
    .capbox { background: #f6f8fc; border-radius: 16px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .row3 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; }
    .counts { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
    .cnt { background: #f3f6fb; border-radius: 14px; padding: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; }
    .cnt strong { font-size: 22px; color: #1d2433; } .cnt span { font-size: 12px; color: var(--lawms-muted); }
    .k-overdue { background: #fde4e4; } .k-overdue strong { color: var(--lawms-red-text); }
    .tabs { display: flex; gap: 18px; border-bottom: 1px solid var(--lawms-line); flex-wrap: wrap; }
    .tabs button { border: 0; background: none; font: inherit; padding: 8px 2px; color: var(--lawms-muted); cursor: pointer; border-bottom: 3px solid transparent; }
    .tabs button.on { color: var(--lawms-navy); font-weight: 700; border-color: var(--lawms-orange); }
    .n { font-size: 12px; background: var(--lawms-tint); border-radius: 999px; padding: 0 7px; margin-inline-start: 4px; }
    .list { list-style: none; margin: 0; padding: 0; }
    .row { width: 100%; display: flex; justify-content: space-between; gap: 10px; align-items: center; padding: 10px 4px; border: 0; border-bottom: 1px solid var(--lawms-line); background: none; font: inherit; text-align: start; color: inherit; text-decoration: none; cursor: pointer; }
    .row:hover { background: #f6f8fc; }
    .tt { display: flex; flex-direction: column; min-width: 0; } .tt small { color: var(--lawms-muted); font-size: 12.5px; }
    .due { font-size: 13px; color: var(--lawms-muted); white-space: nowrap; } .red { color: var(--lawms-red-text); font-weight: 700; }
    .muted { color: var(--lawms-muted); margin: 0; padding: 10px 4px; }
  `,
})
export class PersonWorkloadComponent {
  readonly userId = input<string>('');
  readonly inPanel = input(false);
  private readonly api = inject(KpiApi);
  private readonly panel = inject(SidePanel);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthStore);
  protected readonly language = inject(LanguageService);
  private readonly routeId = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('userId') ?? '')), { initialValue: '' });
  private readonly id = computed(() => this.userId() || this.routeId());
  protected readonly data = signal<PersonWorkload | null>(null);
  protected readonly error = signal('');
  protected readonly tab = signal<Tab>('tasks');
  protected readonly tabs: Tab[] = ['tasks', 'onHold', 'items', 'reviews'];
  protected readonly canCapacity = this.auth.has(P.workload.view);
  protected readonly canRedistribute = computed(() => !!this.data()?.canRedistribute && this.auth.has(P.tasks.assign) && (this.data()?.openTasks.length ?? 0) > 0);
  protected readonly editCapacity = signal(false);
  protected readonly capacity = signal<PersonCapacity | null>(null);
  protected readonly capPoints = signal<number | null>(null);
  protected readonly capReason = signal('');
  protected readonly capUntil = signal('');
  protected readonly busy = signal(false);

  constructor() {
    effect(() => { const id = this.id(); if (id) void this.load(id); });
  }

  protected t(key: string, p?: Record<string, string | number>): string { return this.language.t(key, p); }
  protected readonly name = computed(() => { const u = this.data()?.summary.person.user; return u ? this.language.pick(u.fullNameAr, u.fullNameEn) : ''; });
  protected day(v: string | null): string { return v ? formatShortDate(v, this.language.lang()) : '—'; }
  protected readonly counts = computed(() => {
    const s = this.data()?.summary;
    if (!s) return [];
    return [
      { key: 'open', value: s.openTasks.total }, { key: 'overdue', value: s.overdue }, { key: 'dueSoon', value: s.dueSoon },
      { key: 'onHold', value: s.onHold }, { key: 'reviews', value: s.pendingReviews }, { key: 'routings', value: s.pendingRoutings },
    ];
  });
  protected tabCount(x: Tab): number {
    const d = this.data();
    if (!d) return 0;
    return { tasks: d.openTasks.length, onHold: d.onHold.length, items: d.ownedItems.length, reviews: d.reviews.length }[x];
  }

  protected openTask(x: WorkloadTask): void {
    this.panel.open({ component: TaskDetailComponent, inputs: { reference: x.reference, inPanel: true }, title: 'tasks.detail.panelTitle', fullPageUrl: ['/tasks', x.reference] });
  }

  protected redistribute(): void {
    const d = this.data();
    if (!d) return;
    const id = d.summary.person.user.id;
    this.panel.open({
      component: RedistributeComponent, inputs: { workload: d }, title: 'workload.redistributeTitle', fullPageUrl: ['/workload', id],
      onClose: () => { if (!this.inPanel()) void this.load(id); },
    });
  }

  protected async toggleCapacity(): Promise<void> {
    const open = !this.editCapacity();
    this.editCapacity.set(open);
    if (!open) return;
    try {
      const c = await firstValueFrom(this.api.capacity(this.id()));
      this.capacity.set(c);
      this.capPoints.set(c?.capacityPoints ?? this.data()?.summary.capacity ?? 20);
      this.capReason.set(c?.reason ?? '');
      this.capUntil.set(c?.validUntil ?? '');
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    }
  }

  protected async saveCapacity(): Promise<void> {
    this.busy.set(true);
    try {
      this.capacity.set(await firstValueFrom(this.api.setCapacity(this.id(), { capacityPoints: Number(this.capPoints()), reason: this.capReason().trim(), validUntil: this.capUntil() || null })));
      this.editCapacity.set(false);
      this.snack.open(this.t('workload.capacity.saved'), undefined, { duration: 3000 });
      await this.load(this.id());
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async clearCapacity(): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.clearCapacity(this.id()));
      this.capacity.set(null);
      this.editCapacity.set(false);
      await this.load(this.id());
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    try {
      this.data.set(await firstValueFrom(this.api.person(id)));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
