import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth.api';
import { UserPhotoService } from '../../core/avatar/user-photo.service';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { ConfirmData, ConfirmDialogComponent } from '../admin/shared/confirm-dialog.component';
import { SessionItem } from '../../core/auth/auth.models';
import { AuthSession } from '../../core/auth/auth.session';
import { AuthStore } from '../../core/auth/auth.store';
import { errorMessage, fieldErrors } from '../../core/i18n/error-message';
import { Lang, LanguageService } from '../../core/i18n/language.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon.component';
import { formatDateTime } from '../../core/util/format';
import { describeUserAgent } from '../../core/util/user-agent';
import { P } from '../../core/auth/permissions';
import { AvailabilityChipComponent } from '../../core/availability/availability-chip.component';
import { AvailabilityDialogComponent, AvailabilityDialogData } from '../../core/availability/availability-dialog.component';
import { SetAvailabilityRequest } from '../../core/availability/availability.api';
import { AuditLogComponent } from '../audit/audit-log.component';
import { CameraDialogComponent } from './photo/camera-dialog.component';
import { PhotoCrop } from './photo/crop-math';
import { PHOTO_ACCEPT, checkPhoto } from './photo/image-rules';
import { PhotoAdjustData, PhotoAdjustDialogComponent } from './photo/photo-adjust-dialog.component';

@Component({
  selector: 'lawms-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatButtonToggleModule, MatMenuModule, MatProgressSpinnerModule, TranslatePipe, IconComponent, AvatarComponent, AvailabilityChipComponent, AuditLogComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private readonly api = inject(AuthApi);
  private readonly store = inject(AuthStore);
  private readonly session = inject(AuthSession);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly photos = inject(UserPhotoService);
  protected readonly language = inject(LanguageService);

  protected readonly user = this.store.user;
  protected readonly initial = this.store.initial;
  protected readonly name = computed(() => {
    const u = this.user();
    return u ? this.language.pick(`${u.firstNameAr} ${u.lastNameAr}`, `${u.firstNameEn} ${u.lastNameEn}`) : '';
  });
  protected readonly canSeeOwnActivity = computed(() => this.store.has(P.audit.viewOwn));
  protected readonly roles = computed(() => (this.user()?.roles ?? []).map((r) => this.language.pick(r.nameAr, r.nameEn)).join(' · '));

  protected readonly form = new FormGroup({
    firstNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameAr: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    firstNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastNameEn: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    phoneNumber: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    preferredLanguage: new FormControl<Lang>('ar', { nonNullable: true }),
  });
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly formError = signal('');

  protected readonly uploading = signal(false);

  protected readonly sessions = signal<SessionItem[] | null>(null);
  protected readonly sessionsError = signal('');
  protected readonly ending = signal<string | null>(null);

  constructor() {
    const u = this.user();
    if (u) {
      this.form.setValue({
        firstNameAr: u.firstNameAr, lastNameAr: u.lastNameAr, firstNameEn: u.firstNameEn, lastNameEn: u.lastNameEn,
        phoneNumber: u.phoneNumber ?? '', preferredLanguage: u.preferredLanguage === 'en' ? 'en' : 'ar',
      });
    }
    void this.loadSessions();
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    this.serverErrors.set({});
    this.formError.set('');
    const v = this.form.getRawValue();
    try {
      await firstValueFrom(this.api.updateMe({ ...v, phoneNumber: v.phoneNumber.trim() || null }));
      this.store.patchUser({ ...v, phoneNumber: v.phoneNumber.trim() || null });
      this.language.set(v.preferredLanguage);
      this.snack.open(this.language.t('common.saved'), undefined, { duration: 3000 });
    } catch (e) {
      const fields = fieldErrors(e);
      this.serverErrors.set(fields);
      if (!Object.keys(fields).length) this.formError.set(errorMessage(this.language, e));
    } finally {
      this.saving.set(false);
    }
  }

  protected readonly accept = PHOTO_ACCEPT;

  /**
   * "Take photo" (09-revision §2.1): phones and tablets open their own camera app through the capture input;
   * computers open the live camera dialog.
   */
  protected async takePhoto(cameraInput: HTMLInputElement): Promise<void> {
    if (window.matchMedia?.('(pointer: coarse)').matches) {
      cameraInput.click();
      return;
    }
    const ref = this.dialog.open<CameraDialogComponent, void, Blob>(CameraDialogComponent, { width: '440px', maxWidth: '96vw', autoFocus: 'dialog' });
    const shot = await firstValueFrom(ref.afterClosed());
    if (shot) await this.adjustAndUpload(shot, 'camera.jpg');
  }

  /** "Choose from gallery" or the phone camera: one file. */
  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.adjustAndUpload(file, file.name);
  }

  /** Browser checks (V1–V5), then the crop editor, then the upload of the original with the chosen square. */
  private async adjustAndUpload(file: Blob, fileName: string): Promise<void> {
    const checked = await checkPhoto(file);
    if (!checked.ok) { this.snack.open(this.language.t(checked.problem), undefined, { duration: 6000 }); return; }
    let crop: PhotoCrop | undefined;
    try {
      const ref = this.dialog.open<PhotoAdjustDialogComponent, PhotoAdjustData, PhotoCrop>(PhotoAdjustDialogComponent, {
        data: { image: checked.image }, width: '460px', maxWidth: '96vw', autoFocus: 'dialog',
      });
      crop = await firstValueFrom(ref.afterClosed());
    } finally {
      checked.image.close();
    }
    if (!crop) return;

    this.uploading.set(true);
    try {
      const { photoVersion } = await firstValueFrom(this.api.uploadPhoto(file, fileName, crop));
      this.forgetOwnPhotos();
      this.store.patchUser({ photoVersion });
      this.snack.open(this.language.t('profile.photo.updated'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 6000 });
    } finally {
      this.uploading.set(false);
    }
  }

  protected async removePhoto(): Promise<void> {
    const data: ConfirmData = {
      title: this.language.t('profile.photo.removeTitle'), body: this.language.t('profile.photo.removeBody'),
      confirm: this.language.t('profile.photo.remove'), danger: true,
    };
    const ok = await firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data, width: '420px' }).afterClosed());
    if (!ok) return;
    this.uploading.set(true);
    try {
      await firstValueFrom(this.api.removePhoto());
      this.forgetOwnPhotos();
      this.store.patchUser({ photoVersion: null });
      this.snack.open(this.language.t('profile.photo.removed'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.uploading.set(false);
    }
  }

  private forgetOwnPhotos(): void {
    const id = this.user()?.id;
    if (id) this.photos.forget(id);
  }

  protected device(s: SessionItem) {
    return describeUserAgent(s.userAgent);
  }

  protected when(value: string): string {
    return formatDateTime(value, this.language.lang());
  }

  protected async end(s: SessionItem): Promise<void> {
    this.ending.set(s.familyId);
    try {
      await firstValueFrom(this.api.revokeSession(s.familyId));
      this.sessions.update((list) => (list ?? []).filter((x) => x.familyId !== s.familyId));
      this.snack.open(this.language.t('profile.endConfirm'), undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(errorMessage(this.language, e), undefined, { duration: 5000 });
    } finally {
      this.ending.set(null);
    }
  }

  protected logoutEverywhere(): void {
    void this.session.logoutEverywhere();
  }

  private async loadSessions(): Promise<void> {
    try {
      this.sessions.set(await firstValueFrom(this.api.sessions()));
    } catch (e) {
      this.sessionsError.set(errorMessage(this.language, e));
    }
  }

  protected setAvailability(): void {
    const u = this.user();
    const ref = this.dialog.open<AvailabilityDialogComponent, AvailabilityDialogData, SetAvailabilityRequest>(AvailabilityDialogComponent, {
      data: { isAvailable: u?.isAvailable ?? true, availableFrom: u?.availableFrom ?? null }, width: '460px', maxWidth: '96vw',
    });
    ref.afterClosed().subscribe((r) => {
      if (r) this.store.patchUser({ isAvailable: r.isAvailable, availableFrom: r.availableFrom });
    });
  }}


