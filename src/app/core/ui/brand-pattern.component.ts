import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const PALETTE = ['#264089', '#4DA7EC', '#1AA152', '#F68C1F', '#845BF7', '#ED51BF', '#EC2025', '#F9EC12'];
interface Tile { x: number; y: number; bg: string; fg: string; kind: number; }

/** The brand's geometric tile pattern (decoration only), drawn the same way for a given seed. */
@Component({
  selector: 'lawms-brand-pattern',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg [attr.width]="cols() * cell()" [attr.height]="rows() * cell()" [attr.viewBox]="'0 0 ' + cols() * 44 + ' ' + rows() * 44">
      @for (t of tiles(); track $index) {
        <rect [attr.x]="t.x" [attr.y]="t.y" width="44" height="44" [attr.fill]="t.bg" />
        @switch (t.kind) {
          @case (0) { <path [attr.d]="'M' + t.x + ' ' + (t.y + 44) + ' A44 44 0 0 1 ' + (t.x + 44) + ' ' + t.y + ' L' + (t.x + 44) + ' ' + (t.y + 44) + 'Z'" [attr.fill]="t.fg" /> }
          @case (1) { <circle [attr.cx]="t.x + 22" [attr.cy]="t.y + 22" r="14" [attr.fill]="t.fg" /> }
          @case (2) { <path [attr.d]="'M' + t.x + ' ' + t.y + ' L' + (t.x + 44) + ' ' + t.y + ' L' + t.x + ' ' + (t.y + 44) + 'Z'" [attr.fill]="t.fg" /> }
          @case (3) { <path [attr.d]="'M' + (t.x + 22) + ' ' + (t.y + 4) + ' L' + (t.x + 40) + ' ' + (t.y + 22) + ' L' + (t.x + 22) + ' ' + (t.y + 40) + ' L' + (t.x + 4) + ' ' + (t.y + 22) + 'Z'" [attr.fill]="t.fg" /> }
          @case (4) { <path [attr.d]="'M' + t.x + ' ' + (t.y + 44) + ' A22 22 0 0 1 ' + (t.x + 44) + ' ' + (t.y + 44) + 'Z'" [attr.fill]="t.fg" /> }
          @case (5) { @for (i of bars; track i) { <rect [attr.x]="t.x + 4 + i * 10" [attr.y]="t.y + 4" width="5" height="36" [attr.fill]="t.fg" /> } }
        }
      }
    </svg>
  `,
  styles: `:host { display: block; overflow: hidden; line-height: 0; } svg { display: block; }`,
})
export class BrandPatternComponent {
  readonly cols = input(10);
  readonly rows = input(2);
  readonly cell = input(44);
  readonly seed = input(21);
  protected readonly bars = [0, 1, 2, 3];
  protected readonly tiles = computed<Tile[]>(() => {
    let state = this.seed() * 9301 + 49297;
    const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
    const out: Tile[] = [];
    for (let y = 0; y < this.rows(); y++) {
      for (let x = 0; x < this.cols(); x++) {
        out.push({ x: x * 44, y: y * 44, bg: PALETTE[Math.floor(rand() * 8)], fg: PALETTE[Math.floor(rand() * 8)], kind: Math.floor(rand() * 7) });
      }
    }
    return out;
  });
}
