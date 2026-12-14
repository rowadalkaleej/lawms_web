import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, signal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { Viewport } from '../viewport';
import { clampWidth, sheetAfterKey, sheetAt, widthAfterKey, widthAt } from './panel-geometry';
import { SidePanel } from './side-panel.service';

/**
 * The floating side panel (design C). It covers the shell's content area from the side away from the sidebar.
 * Drag the round handle to resize; release it at the far edge, or press the square button, to open the
 * record's full-page route instead. On phones (design R1) it is a bottom sheet: drag its grabber to the top
 * for the full page, or down to close it.
 */
@Component({
  selector: 'lawms-side-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgComponentOutlet, NgTemplateOutlet, MatTooltipModule, TranslatePipe, IconComponent],
  templateUrl: './side-panel.component.html',
  styleUrl: './side-panel.component.scss',
  host: { '[class.open]': '!!panel.current()', '[class.dragging]': 'dragging()', '[class.phone]': 'viewport.phone()', '(document:keydown.escape)': 'escape()' },
})
export class SidePanelComponent {
  protected readonly panel = inject(SidePanel);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly viewport = inject(Viewport);

  /** null: the default size from the styles (560px or 62% of the area; 86% of the screen for the sheet). */
  protected readonly width = signal<number | null>(null);
  protected readonly height = signal<number | null>(null);
  protected readonly dragging = signal(false);
  protected readonly nearFull = signal(false);
  protected readonly nearClose = signal(false);

  constructor() {
    // Every panel opens at the default size.
    effect(() => {
      if (this.panel.current()) {
        this.width.set(null);
        this.height.set(null);
        this.cancelDrag();
      }
    });
  }

  /** The phone sheet is a modal dialog, so Escape closes it (keyboards on tablets and phones). */
  protected escape(): void {
    if (this.viewport.phone() && this.panel.current()) this.panel.close();
  }

  protected startDrag(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.width.set(clampWidth(this.frameWidth(), this.areaWidth()));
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
    this.nearClose.set(false);
  }

  protected key(e: KeyboardEvent): void {
    const next = widthAfterKey(e.key, clampWidth(this.frameWidth(), this.areaWidth()), this.areaWidth(), this.language.isRtl());
    if (!next) return;
    e.preventDefault();
    if (next.full) this.panel.openFullPage();
    else this.width.set(next.width);
  }

  protected startSheetDrag(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.height.set(this.sheetHeight());
    this.dragging.set(true);
  }

  protected sheetDrag(e: PointerEvent): void {
    if (!this.dragging()) return;
    const r = this.host.nativeElement.getBoundingClientRect();
    const next = sheetAt(e.clientY, { top: r.top, bottom: r.bottom });
    this.height.set(next.height);
    this.nearFull.set(next.full);
    this.nearClose.set(next.close);
  }

  protected endSheetDrag(): void {
    if (!this.dragging()) return;
    const full = this.nearFull();
    const close = this.nearClose();
    this.cancelDrag();
    if (full) this.panel.openFullPage();
    else if (close) this.panel.close();
  }

  protected sheetKey(e: KeyboardEvent): void {
    const next = sheetAfterKey(e.key, this.sheetHeight(), this.host.nativeElement.getBoundingClientRect().height);
    if (!next) return;
    e.preventDefault();
    if (next.full) this.panel.openFullPage();
    else this.height.set(next.height);
  }

  private sheetHeight(): number {
    return this.host.nativeElement.querySelector('.sheet')?.getBoundingClientRect().height ?? 0;
  }

  private frameWidth(): number {
    return this.host.nativeElement.querySelector('.frame')?.getBoundingClientRect().width ?? 0;
  }

  private areaWidth(): number {
    return this.host.nativeElement.getBoundingClientRect().width;
  }
}
