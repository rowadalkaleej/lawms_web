import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';

/** i18n key of a camera problem (09-revision §2.1). */
export function cameraProblem(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'profile.photo.cameraBlocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return 'profile.photo.cameraNone';
  return 'profile.photo.cameraFailed';
}

/**
 * Desktop / laptop camera (feature 02 revision 1, 09-revision §2.2): live picture in a round frame, mirrored
 * like a selfie. Capture, then Retake or Use photo. Only the single still picture leaves the dialog (as a
 * high-quality JPEG); nothing is recorded, and the camera is turned off however the dialog closes.
 */
@Component({
  selector: 'lawms-camera-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatProgressSpinnerModule, TranslatePipe, IconComponent],
  template: `
    <h2 mat-dialog-title>{{ 'profile.photo.cameraTitle' | t }}</h2>
    <mat-dialog-content>
      @if (problem(); as p) {
        <div class="lawms-alert error" role="alert" data-testid="camera-problem"><lawms-icon name="alert" [size]="20" /><span>{{ p | t }}</span></div>
      } @else {
        <div class="frame">
          <video #video autoplay playsinline muted [hidden]="!!shot()" data-testid="camera-video"></video>
          @if (shot(); as s) { <img [src]="s" alt="" data-testid="camera-shot" /> }
          @if (!ready() && !shot()) { <span class="wait"><mat-spinner [diameter]="34" /></span> }
          <span class="ring" aria-hidden="true"></span>
        </div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | t }}</button>
      @if (!problem()) {
        @if (shot()) {
          <button mat-stroked-button type="button" (click)="retake()" data-testid="camera-retake">{{ 'profile.photo.retake' | t }}</button>
          <button mat-flat-button class="lawms-cta" type="button" (click)="use()" data-testid="camera-use">{{ 'profile.photo.usePhoto' | t }}</button>
        } @else {
          <button mat-flat-button class="lawms-cta" type="button" (click)="capture()" [disabled]="!ready()" data-testid="camera-capture">
            <lawms-icon name="camera" [size]="18" class="gap" />{{ 'profile.photo.capture' | t }}
          </button>
        }
      }
    </mat-dialog-actions>
  `,
  styles: `
    .frame { position: relative; width: min(340px, 74vw); aspect-ratio: 1; margin: 0 auto; border-radius: 18px; overflow: hidden; background: #0e2350; }
    video, img { width: 100%; height: 100%; object-fit: cover; display: block; transform: scaleX(-1); }
    img { transform: none; }
    .ring { position: absolute; inset: 0; pointer-events: none; border-radius: 18px;
      background: radial-gradient(circle closest-side at center, transparent 0 91%, rgba(255,255,255,.95) 91% 92%, rgba(14,35,80,.6) 92%); }
    .wait { position: absolute; inset: 0; display: grid; place-items: center; }
    .gap { margin-inline-end: 6px; }
  `,
})
export class CameraDialogComponent implements OnInit, OnDestroy {
  private readonly ref = inject(MatDialogRef<CameraDialogComponent, Blob>);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  protected readonly problem = signal<string | null>(null);
  protected readonly ready = signal(false);
  protected readonly shot = signal<string | null>(null);
  private stream: MediaStream | null = null;
  private blob: Blob | null = null;
  private closed = false;

  async ngOnInit(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.problem.set('profile.photo.cameraNone');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (this.closed) { stream.getTracks().forEach((t) => t.stop()); return; }
      this.stream = stream;
      const video = this.video()?.nativeElement;
      if (video) {
        video.srcObject = stream;
        video.onloadedmetadata = () => this.ready.set(true);
      }
    } catch (e) {
      this.problem.set(cameraProblem(e));
    }
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.stop();
    const s = this.shot();
    if (s) URL.revokeObjectURL(s);
  }

  /** The still is mirrored like the live picture, so the user gets exactly what they saw. */
  protected async capture(): Promise<void> {
    const video = this.video()?.nativeElement;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0);
    this.blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    if (this.blob) this.shot.set(URL.createObjectURL(this.blob));
  }

  protected retake(): void {
    const s = this.shot();
    if (s) URL.revokeObjectURL(s);
    this.shot.set(null);
    this.blob = null;
  }

  protected use(): void {
    if (!this.blob) return;
    this.stop();
    this.ref.close(this.blob);
  }

  private stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
