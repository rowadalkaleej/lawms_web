import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../core/ui/icon.component';

/** Page frame for signed-out screens: school logo band, letterhead block with the language switch, footer. */
@Component({
  selector: 'lawms-auth-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <header class="band">
      <div class="school"><img src="/brand/rais-logo-blue.png" [alt]="'app.school' | t" width="60" height="60" /></div>
      <span class="slash" aria-hidden="true"></span>
      <div class="block">
        <button type="button" class="lang" (click)="language.toggle()"><lawms-icon name="globe" [size]="18" />{{ 'app.switchLang' | t }}</button>
      </div>
    </header>
    <main class="body"><ng-content /></main>
    <footer>{{ 'auth.login.copyright' | t: { year: year } }}</footer>
  `,
  styles: `
    :host { min-height: 100vh; display: flex; flex-direction: column; background: var(--lawms-bg); }
    .band { display: flex; align-items: stretch; height: 76px; background: #fff; box-shadow: var(--lawms-shadow); }
    .school { flex: 1; display: flex; align-items: center; padding: 0 40px; }
    .school img { object-fit: contain; }
    .slash { width: 40px; background: var(--lawms-orange); clip-path: polygon(45% 0, 100% 0, 55% 100%, 0 100%); }
    .block { width: 340px; max-width: 45vw; background: var(--lawms-navy); clip-path: polygon(10% 0, 100% 0, 100% 100%, 0 100%); display: flex; align-items: center; justify-content: flex-end; padding: 0 32px; }
    :host-context([dir=ltr]) .slash { clip-path: polygon(0 0, 55% 0, 100% 100%, 45% 100%); }
    :host-context([dir=ltr]) .block { clip-path: polygon(0 0, 100% 0, 100% 100%, 10% 100%); }
    .lang { height: 44px; border: 1px solid rgba(255,255,255,.4); background: transparent; color: #fff; border-radius: 12px; padding: 0 16px; display: inline-flex; align-items: center; gap: 8px; font: inherit; font-size: 14px; cursor: pointer; }
    .lang:hover { background: rgba(255,255,255,.1); }
    .body { flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px 20px; }
    footer { text-align: center; padding: 0 16px 24px; font-size: 13px; color: var(--lawms-muted); }
  `,
})
export class AuthFrameComponent {
  protected readonly language = inject(LanguageService);
  protected readonly year = new Date().getFullYear();
}
