import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, signal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { PANEL_DEFAULT_WIDTH, clampWidth, widthAfterKey, widthAt } from './panel-geometry';
import { SidePanel } from './side-panel.service';

/**
 * The floating side panel (design C). It covers the shell's content area from the side away from the sidebar.
 * Drag the round handle to resize; release it at the far edge, or press the square button, to open the
 * record's full-page route instead.
 */
@Component({
  selector: 'lawms-side-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgComponentOutlet, MatTooltipModule, TranslatePipe, IconComponent],
  templateUrl: './side-panel.component.html',
  styleUrl: './side-panel.component.scss',
  host: { '[class.open]': '!!panel.current()', '[class.dragging]': 'dragging()' },
})
export class SidePanelComponent {
  protected readonly panel = inject(SidePanel);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly width = signal(PANEL_DEFAULT_WIDTH);
  protected readonly dragging = signal(false);
  protected readonly nearFull = signal(false);

  constructor() {
    // Every panel opens at the default width.
    effect(() => {
      if (this.panel.current()) {
        this.width.set(PANEL_DEFAULT_WIDTH);
        this.dragging.set(false);
        this.nearFull.set(false);
      }
    });
  }

  protected startDrag(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.width.set(clampWidth(this.width(), this.areaWidth()));
    this.dragging.set(true);
  }

  protected drag(e: PointerEvent): void {
    if (!this.dragging()) return;
    const r = this.host.nativeElement.getBoundingClientRect();
    const next = widthAt(e.clientX, { left: r.left, right: r.right }, this.language.isRtl());
    this.width.set(next.width);
    this.nearFull.set(next.full);
  }

  protected endDrag(): void {
    if (!this.dragging()) return;
    const full = this.nearFull();
    this.dragging.set(false);
    this.nearFull.set(false);
    if (full) this.panel.openFullPage();
  }

  protected cancelDrag(): void {
    this.dragging.set(false);
    this.nearFull.set(false);
  }

  protected key(e: KeyboardEvent): void {
    const next = widthAfterKey(e.key, clampWidth(this.width(), this.areaWidth()), this.areaWidth(), this.language.isRtl());
    if (!next) return;
    e.preventDefault();
    if (next.full) this.panel.openFullPage();
    else this.width.set(next.width);
  }

  private areaWidth(): number {
    return this.host.nativeElement.getBoundingClientRect().width;
  }
}
