import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthStore } from '../core/auth/auth.store';
import { LanguageService } from '../core/i18n/language.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { IconComponent } from '../core/ui/icon.component';
import { IconName } from '../core/ui/icons';

/** 403, 404 and "coming soon" placeholder pages; `data.kind` picks which. */
@Component({
  selector: 'lawms-status-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, TranslatePipe, IconComponent],
  template: `
    <section class="lawms-card box">
      <span class="badge" [class]="kind()"><lawms-icon [name]="icon()" [size]="30" /></span>
      @if (kind() === 'overview') {
        <h1>{{ 'pages.welcome' | t: { name: name() } }}</h1>
      } @else {
        <h1>{{ titleKey() | t }}</h1>
      }
      <p>{{ bodyKey() | t }}</p>
      @if (kind() !== 'overview' && kind() !== 'placeholder') {
        <a mat-flat-button routerLink="/">{{ 'pages.home' | t }}</a>
      }
    </section>
  `,
  styles: `
    .box { max-width: 640px; margin: 40px auto; padding: 40px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .badge { width: 72px; height: 72px; border-radius: 22px; display: inline-flex; align-items: center; justify-content: center; background: var(--lawms-tint); color: var(--lawms-navy); }
    .badge.forbidden { background: #fdecec; color: var(--lawms-red-text); }
    h1 { margin: 8px 0 0; font-size: 26px; color: var(--lawms-navy); }
    p { margin: 0; color: var(--lawms-muted); line-height: 1.7; }
  `,
})
export class StatusPageComponent {
  private readonly data = toSignal(inject(ActivatedRoute).data, { initialValue: {} as Record<string, unknown> });
  private readonly store = inject(AuthStore);
  private readonly language = inject(LanguageService);
  protected readonly kind = computed(() => (this.data()['kind'] as string) ?? 'placeholder');
  protected readonly icon = computed<IconName>(() => ({ forbidden: 'lock', notFound: 'search', overview: 'home' } as Record<string, IconName>)[this.kind()] ?? 'clock');
  protected readonly titleKey = computed(() => ({ forbidden: 'pages.forbiddenTitle', notFound: 'pages.notFoundTitle' } as Record<string, string>)[this.kind()] ?? 'pages.placeholderTitle');
  protected readonly bodyKey = computed(() => ({ forbidden: 'pages.forbiddenBody', notFound: 'pages.notFoundBody' } as Record<string, string>)[this.kind()] ?? 'pages.placeholderBody');
  protected readonly name = computed(() => {
    const u = this.store.user();
    return u ? this.language.pick(u.firstNameAr, u.firstNameEn) : '';
  });
}
