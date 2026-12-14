import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The Rowad Legal mark: a RAIS-style ring with the word LEGAL, an open book and a scale.
 * `color` paints the line work; the fulcrum stays brand orange.
 */
@Component({
  selector: 'lawms-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'img', '[attr.aria-label]': 'label()' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 120 120">
      <path [attr.id]="arcId" d="M22 58 A38 38 0 0 1 98 58" fill="none" />
      <text font-family="DIN Next LT Arabic, sans-serif" font-weight="700" font-size="17" letter-spacing="5" [attr.fill]="color()">
        <textPath [attr.href]="'#' + arcId" startOffset="50%" text-anchor="middle">LEGAL</textPath>
      </text>
      <path d="M14 64 A46 46 0 0 0 106 64" [attr.stroke]="color()" stroke-width="5" fill="none" stroke-linecap="round" />
      <path d="M28 62 C38 58 48 60 58 66 L58 98 C48 92 38 90 28 94 Z" [attr.stroke]="color()" stroke-width="5" fill="none" stroke-linejoin="round" />
      <path d="M62 66 C72 60 82 58 92 62 L92 94 C82 90 72 92 62 98 Z" [attr.fill]="color()" [attr.stroke]="color()" stroke-width="5" stroke-linejoin="round" />
      <path d="M44 47 H76" [attr.stroke]="color()" stroke-width="4.5" stroke-linecap="round" />
      <path d="M60 47 L67 58 L53 58 Z" fill="#F68C1F" />
      <path d="M40 47 L36 55 H48 Z M80 47 L76 55 H88 Z" [attr.fill]="color()" />
    </svg>
  `,
  styles: `:host { display: inline-flex; flex: 0 0 auto; } svg { display: block; }`,
})
export class LogoComponent {
  private static next = 0;
  protected readonly arcId = `lawms-logo-arc-${LogoComponent.next++}`;
  readonly size = input(48);
  readonly color = input('#264089');
  readonly label = input('رواد القانونية');
}
