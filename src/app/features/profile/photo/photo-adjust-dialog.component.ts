import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatSliderModule } from '@angular/material/slider';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { CropView, PhotoCrop, clampView, cropSide, drawView, initialView, maxZoom, panView, rotateView, toCrop } from './crop-math';

export interface PhotoAdjustData { image: ImageBitmap }

const PAD = 24;          // stage margin around the circle, where the dimmed picture still shows

/**
 * "Adjust photo" (feature 02 revision 1, 09-revision §2.3): the picture under a round frame, like Facebook.
 * Drag to move, zoom with the slider, the mouse wheel or a pinch, rotate 90°, live previews at list and
 * card size. Nothing is uploaded here; Save closes with the crop box, Cancel with nothing.
 * Keyboard: arrows move, + / − zoom, R rotates.
 */
@Component({
  selector: 'lawms-photo-adjust-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatSliderModule, TranslatePipe, IconComponent],
  template: `
    <h2 mat-dialog-title>{{ 'profile.photo.adjustTitle' | t }}</h2>
    <mat-dialog-content>
      <div class="stage-wrap" #wrap>
        <canvas #stage class="stage" tabindex="0" role="img" data-testid="photo-stage"
          [attr.aria-label]="'profile.photo.adjustHelp' | t"
          (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)"
          (wheel)="wheel($event)" (keydown)="key($event)"></canvas>
      </div>
      <p class="help">{{ 'profile.photo.adjustHelp' | t }}</p>
      <div class="tools">
        <lawms-icon name="minus" [size]="18" aria-hidden="true" />
        <mat-slider class="zoom" [min]="1" [max]="zoomMax()" [step]="0.01" [disabled]="zoomMax() <= 1">
          <input matSliderThumb [ngModel]="view().zoom" (ngModelChange)="setZoom($event)" [attr.aria-label]="'profile.photo.zoom' | t" data-testid="photo-zoom" />
        </mat-slider>
        <lawms-icon name="plus" [size]="18" aria-hidden="true" />
        <button mat-stroked-button type="button" (click)="rotate()" data-testid="photo-rotate">
          <lawms-icon name="rotate" [size]="18" class="gap" />{{ 'profile.photo.rotate' | t }}
        </button>
      </div>
      <div class="previews" aria-hidden="true">
        <span class="label">{{ 'profile.photo.preview' | t }}</span>
        <canvas #p0 class="pv" width="80" height="80" style="width:40px;height:40px"></canvas>
        <canvas #p1 class="pv" width="192" height="192" style="width:96px;height:96px"></canvas>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close data-testid="photo-cancel">{{ 'common.cancel' | t }}</button>
      <button mat-flat-button class="lawms-cta" type="button" (click)="save()" data-testid="photo-save">{{ 'profile.photo.save' | t }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .stage-wrap { display: flex; justify-content: center; }
    .stage { display: block; touch-action: none; cursor: grab; border-radius: 18px; background: #0e2350; }
    .stage:focus-visible { outline: 3px solid var(--lawms-sky); outline-offset: 3px; }
    .stage:active { cursor: grabbing; }
    .help { margin: 6px 0 0; font-size: 13px; color: var(--lawms-muted); text-align: center; }
    .tools { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
    .zoom { flex: 1 1 auto; min-width: 0; }
    .tools button { flex: 0 0 auto; }
    .previews { display: flex; align-items: center; gap: 12px; justify-content: center; margin: 12px 0 4px; }
    .gap { margin-inline-end: 6px; }
    mat-dialog-content { overflow-x: hidden; }
    .label { font-size: 13px; color: var(--lawms-muted); }
    .pv { border-radius: 50%; box-shadow: 0 0 0 1px var(--lawms-line); background: #fff; }
  `,
})
export class PhotoAdjustDialogComponent implements AfterViewInit, OnDestroy {
  private readonly data = inject<PhotoAdjustData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PhotoAdjustDialogComponent, PhotoCrop>);
  private readonly wrap = viewChild.required<ElementRef<HTMLElement>>('wrap');
  private readonly stage = viewChild.required<ElementRef<HTMLCanvasElement>>('stage');
  private readonly p0 = viewChild.required<ElementRef<HTMLCanvasElement>>('p0');
  private readonly p1 = viewChild.required<ElementRef<HTMLCanvasElement>>('p1');

  readonly view = signal<CropView>(initialView(this.data.image.width, this.data.image.height));
  protected readonly zoomMax = signal(maxZoom(this.data.image));

  private side = 280;      // circle diameter on screen (CSS pixels)
  private frame = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchStart: { distance: number; zoom: number } | null = null;

  ngAfterViewInit(): void {
    const available = Math.min(this.wrap().nativeElement.clientWidth || 320, 320);
    this.side = Math.max(180, available - 2 * PAD);
    const stage = this.stage().nativeElement;
    const css = this.side + 2 * PAD;
    const dpr = window.devicePixelRatio || 1;
    stage.width = Math.round(css * dpr);
    stage.height = Math.round(css * dpr);
    stage.style.width = `${css}px`;
    stage.style.height = `${css}px`;
    this.render();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }

  protected setZoom(zoom: number): void { this.update({ ...this.view(), zoom }); }
  protected rotate(): void { this.update(rotateView(this.view())); }

  protected save(): void { this.ref.close(toCrop(this.view())); }

  protected down(e: PointerEvent): void {
    this.stage().nativeElement.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) this.pinchStart = { distance: this.distance(), zoom: this.view().zoom };
  }

  protected move(e: PointerEvent): void {
    const last = this.pointers.get(e.pointerId);
    if (!last) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2 && this.pinchStart) {
      this.update({ ...this.view(), zoom: this.pinchStart.zoom * (this.distance() / this.pinchStart.distance) });
      return;
    }
    this.update(panView(this.view(), e.clientX - last.x, e.clientY - last.y, this.scale()));
  }

  protected up(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = null;
  }

  protected wheel(e: WheelEvent): void {
    e.preventDefault();
    this.update({ ...this.view(), zoom: this.view().zoom * Math.exp(-e.deltaY * 0.0015) });
  }

  protected key(e: KeyboardEvent): void {
    const step = 12;
    const v = this.view();
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) this.update(panView(v, moves[e.key][0], moves[e.key][1], this.scale()));
    else if (e.key === '+' || e.key === '=') this.update({ ...v, zoom: v.zoom * 1.1 });
    else if (e.key === '-' || e.key === '_') this.update({ ...v, zoom: v.zoom / 1.1 });
    else if (e.key === 'r' || e.key === 'R') this.rotate();
    else return;
    e.preventDefault();
  }

  private update(next: CropView): void {
    this.view.set(clampView(next));
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.render());
  }

  private scale(): number { return this.side / cropSide(this.view()); }

  private distance(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }

  private render(): void {
    const v = this.view();
    const stage = this.stage().nativeElement;
    const ctx = stage.getContext('2d');
    if (!ctx) return;
    const dpr = stage.width / (this.side + 2 * PAD);
    const side = this.side * dpr;
    const centre = stage.width / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, stage.width, stage.height);
    drawView(ctx, this.data.image, v, side, centre, centre);
    // Dim everything outside the circle, then outline it.
    ctx.save();
    ctx.fillStyle = 'rgba(14, 35, 80, 0.62)';
    ctx.beginPath();
    ctx.rect(0, 0, stage.width, stage.height);
    ctx.arc(centre, centre, side / 2, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.arc(centre, centre, side / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Live previews at list (40 px) and card (96 px) size, drawn at 2× for sharp screens.
    [this.p0(), this.p1()].forEach((c) => {
      const canvas = c.nativeElement;
      const pctx = canvas.getContext('2d');
      if (!pctx) return;
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.clearRect(0, 0, canvas.width, canvas.height);
      drawView(pctx, this.data.image, v, canvas.width, canvas.width / 2, canvas.height / 2);
    });
  }
}
