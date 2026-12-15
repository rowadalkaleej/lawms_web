import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggle, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../../core/i18n/error-message';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { categoryIcon } from '../../../core/notifications/notification-links';
import { NotificationsApi } from '../../../core/notifications/notifications.api';
import { AdminChannel, TypeSettings, TypeSettingsRequest } from '../../../core/notifications/notifications.models';
import { IconComponent } from '../../../core/ui/icon.component';
import { ConfirmData, ConfirmDialogComponent } from '../shared/confirm-dialog.component';

type Ch = 'inApp' | 'email';
interface Group { key: string; label: string; types: TypeSettings[]; }

/**
 * Organisation defaults and locks (06-frontend §3.4), design B (owner's pick): one expandable row per type;
 * the row shows what everyone gets, the open row has the default and lock switches per channel.
 */
@Component({
  selector: 'lawms-notification-type-defaults',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatSlideToggleModule, TranslatePipe, IconComponent],
  template: `
    <p class="hint">{{ 'notifications.admin.defaultsHint' | t }}</p>
    @if (error()) { <div class="lawms-alert error" role="alert">{{ error() }}</div> }
    @for (g of groups(); track g.key) {
      <h2 class="group">{{ g.label }}</h2>
      @for (t of g.types; track t.type) {
        <div class="row" [class.open]="isOpen(t.type)" [class.flash]="highlight() === t.type" [attr.data-type]="t.type" [id]="'type-' + t.type">
          <button type="button" class="head" (click)="toggle(t.type)" [attr.aria-expanded]="isOpen(t.type)" [attr.aria-controls]="'body-' + t.type" data-testid="type-row">
            <span class="cat" [attr.data-category]="t.category"><lawms-icon [name]="icon(t)" [size]="18" /></span>
            <span class="name"><span>{{ label(t) }}</span><span class="desc">{{ desc(t) }}</span></span>
            @for (c of channels; track c) {
              <span class="state" [attr.data-channel]="c">
                <lawms-icon [name]="c === 'inApp' ? 'app' : 'mail'" [size]="15" />
                @if (t[c]; as s) {
                  @if (s.mandatory) { <span class="pill must"><lawms-icon name="lock" [size]="11" />{{ 'notifications.admin.mandatory' | t }}</span> }
                  @else { <span class="pill" [class.on]="s.enabled">{{ (s.enabled ? 'notifications.admin.on' : 'notifications.admin.off') | t }}</span>
                    @if (s.locked) { <lawms-icon name="lock" [size]="13" class="locked" [label]="'notifications.admin.locked' | t" /> } }
                } @else { <span class="pill na">—</span> }
              </span>
            }
            <lawms-icon name="down" [size]="18" class="chev" />
          </button>
          @if (isOpen(t.type)) {
            <div class="body" [id]="'body-' + t.type">
              @for (c of channels; track c) {
                <div class="col" [attr.data-channel]="c">
                  <div class="col-head"><lawms-icon [name]="c === 'inApp' ? 'app' : 'mail'" [size]="16" />{{ 'notifications.channels.' + (c === 'inApp' ? 'in_app' : 'email') | t }}</div>
                  @if (t[c]; as s) {
                    @if (s.mandatory) {
                      <p class="muted"><lawms-icon name="lock" [size]="13" /> {{ 'notifications.admin.mandatoryHint' | t }}</p>
                    } @else {
                      <mat-slide-toggle [checked]="s.enabled" [disabled]="busy()" (change)="save(t, c, { enabled: $event.checked }, $event.source)" data-testid="default-toggle">{{ 'notifications.admin.onByDefault' | t }}</mat-slide-toggle>
                      <mat-slide-toggle [checked]="s.locked" [disabled]="busy()" (change)="save(t, c, { locked: $event.checked }, $event.source)" data-testid="lock-toggle">{{ 'notifications.admin.lock' | t }}</mat-slide-toggle>
                      <span class="count">{{ 'notifications.admin.overriding' | t: { n: c === 'inApp' ? t.usersOverriding.inApp : t.usersOverriding.email } }}</span>
                    }
                  } @else {
                    <p class="muted">{{ 'notifications.preferences.notAvailable' | t }}</p>
                  }
                </div>
              }
              <div class="end">
                <button mat-stroked-button type="button" (click)="reset(t)" [disabled]="busy()" data-testid="type-reset"><lawms-icon name="refresh" [size]="15" class="gap" />{{ 'notifications.admin.resetType' | t }}</button>
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .hint { color: var(--lawms-muted); font-size: 14px; margin: 14px 0 4px; line-height: 1.6; }
    .group { margin: 10px 0 0; font-size: 15px; color: var(--lawms-navy); }
    .row { border: 1px solid var(--lawms-line); border-radius: 16px; background: #fff; }
    .row.flash { box-shadow: 0 0 0 3px var(--lawms-orange); }
    .head { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 12px 16px; }
    .head:focus-visible { outline: 3px solid var(--lawms-sky); border-radius: 16px; }
    .cat { width: 34px; height: 34px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; background: var(--lawms-tint); color: var(--lawms-navy); }
    .cat[data-category=access] { background: #efe9fe; color: #5b36c9; }
    .cat[data-category=availability] { background: #e3f5ea; color: #11693a; }
    .cat[data-category=audit] { background: #feebdb; color: #8a4300; }
    .cat[data-category=action_required] { background: #fdecea; color: #b3261e; }
    .name { flex: 1; min-width: 0; display: flex; flex-direction: column; font-weight: 500; font-size: 15px; }
    .desc { font-weight: 400; font-size: 12.5px; color: var(--lawms-muted); }
    .state { display: inline-flex; align-items: center; gap: 6px; color: var(--lawms-muted); min-width: 110px; }
    .pill { font-size: 12px; padding: 2px 9px; border-radius: 999px; background: #eef1f6; color: var(--lawms-muted); }
    .pill.on { background: #e3f5ea; color: var(--lawms-green-text); }
    .pill.must { background: var(--lawms-tint); color: var(--lawms-navy); display: inline-flex; gap: 3px; align-items: center; }
    .locked { color: var(--lawms-orange-text); }
    .chev { color: var(--lawms-navy); transition: transform .15s; }
    .open .chev { transform: rotate(180deg); }
    .body { margin: 0 16px 14px; padding: 14px; border-radius: 14px; background: #f6f9fe; display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .col { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    .col-head { font-weight: 500; display: flex; gap: 6px; align-items: center; }
    .count { font-size: 12.5px; color: var(--lawms-muted); }
    .muted { margin: 0; font-size: 13.5px; color: var(--lawms-muted); }
    .end { grid-column: 1 / -1; display: flex; justify-content: flex-end; }
    .gap { margin-inline-end: 6px; }
    @media (max-width: 700px) {
      .head { flex-wrap: wrap; }
      .name { flex-basis: calc(100% - 100px); }
      .state { min-width: 0; }
      .body { grid-template-columns: 1fr; }
    }
  `,
})
export class TypeDefaultsComponent {
  private readonly api = inject(NotificationsApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly language = inject(LanguageService);
  /** ?type=audit.alert from the audit settings: open and highlight that row. */
  readonly highlight = input<string | null>(null);

  protected readonly channels: Ch[] = ['inApp', 'email'];
  protected readonly types = signal<TypeSettings[]>([]);
  protected readonly open = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly groups = computed<Group[]>(() => {
    const out: Group[] = [];
    for (const t of this.types()) {
      let g = out.find((x) => x.key === t.category);
      if (!g) out.push((g = { key: t.category, label: this.language.pick(t.categoryLabelAr, t.categoryLabelEn), types: [] }));
      g.types.push(t);
    }
    return out;
  });

  constructor() {
    void this.load();
    effect(() => {
      const h = this.highlight();
      if (!h) return;
      untracked(() => {
        this.open.update((s) => new Set([...s, h]));
        setTimeout(() => document.getElementById('type-' + h)?.scrollIntoView({ block: 'center' }), 50);
      });
    });
  }

  protected label(t: TypeSettings): string { return this.language.pick(t.labelAr, t.labelEn); }
  protected desc(t: TypeSettings): string { return this.language.pick(t.descriptionAr, t.descriptionEn); }
  protected icon(t: TypeSettings) { return categoryIcon(t.category); }
  protected isOpen(type: string): boolean { return this.open().has(type); }
  protected toggle(type: string): void {
    this.open.update((s) => { const n = new Set(s); if (n.has(type)) n.delete(type); else n.add(type); return n; });
  }

  protected async save(t: TypeSettings, c: Ch, patch: Partial<AdminChannel>, source?: MatSlideToggle): Promise<void> {
    const cur = t[c];
    if (!cur) return;
    const next = { ...cur, ...patch };
    const count = c === 'inApp' ? t.usersOverriding.inApp : t.usersOverriding.email;
    if (patch.locked && count > 0) {
      const data: ConfirmData = {
        title: this.language.t('notifications.admin.lockTitle'),
        body: this.language.t('notifications.admin.lockBody', { n: count }),
        confirm: this.language.t('notifications.admin.lock'),
      };
      if (!(await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '480px' }).afterClosed()))) {
        if (source) source.checked = !source.checked; // put the switch back
        return;
      }
    }
    const req: TypeSettingsRequest = {
      inApp: t.inApp && !t.inApp.mandatory ? { enabled: t.inApp.enabled, locked: t.inApp.locked } : null,
      email: t.email && !t.email.mandatory ? { enabled: t.email.enabled, locked: t.email.locked } : null,
    };
    req[c] = { enabled: next.enabled, locked: next.locked };
    this.replace({ ...t, [c]: next });
    await this.run(() => firstValueFrom(this.api.setType(t.type, req)), t);
  }

  protected async reset(t: TypeSettings): Promise<void> {
    await this.run(() => firstValueFrom(this.api.resetType(t.type)), t);
  }

  private async run(call: () => Promise<TypeSettings>, before: TypeSettings): Promise<boolean> {
    this.busy.set(true);
    try {
      this.replace(await call());
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 2500 });
      return true;
    } catch (e) {
      this.replace(before);
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private replace(t: TypeSettings): void {
    this.types.update((l) => l.map((x) => (x.type === t.type ? t : x)));
  }

  private async load(): Promise<void> {
    try {
      this.types.set(await firstValueFrom(this.api.types()));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(this.language, e));
    }
  }
}
