import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { UserPhotoService, photoSizeFor } from '../../core/avatar/user-photo.service';

export type Gender = 'male' | 'female';

/** Default pictures picked by the owner (feature 02, Q1): M10 and F10b. */
export const DEFAULT_AVATARS: Record<Gender, string> = {
  male: 'avatars/male.svg',
  female: 'avatars/female.svg',
};

/**
 * A user's picture (feature 02, 03-design §2): the uploaded photo, else the default for their gender,
 * else the initial-letter circle used before this feature. Fixed size, so nothing shifts while loading.
 */
@Component({
  selector: 'lawms-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'lawms-avatar',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.border-radius]': 'radius()',
    '[style.background]': 'shown() === "initial" ? bg() : null',
    '[style.color]': 'fg()',
    '[style.font-size.px]': 'size() * 0.42',
    '[attr.data-avatar]': 'shown()',
  },
  template: `
    @switch (shown()) {
      @case ('photo') { <img [src]="photoUrl()" [attr.alt]="decorative() ? '' : name()" draggable="false" /> }
      @case ('default') { <img [src]="defaultUrl()" [attr.alt]="decorative() ? '' : name()" draggable="false" /> }
      @default { <span [attr.aria-hidden]="decorative() ? 'true' : null" [attr.aria-label]="decorative() ? null : name()">{{ initial() }}</span> }
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; justify-content: center; overflow: hidden; flex: 0 0 auto;
      font-weight: 700; line-height: 1; user-select: none; }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
  `,
})
export class AvatarComponent {
  private readonly photos = inject(UserPhotoService);

  readonly userId = input<string | null | undefined>(null);
  readonly name = input('');
  readonly gender = input<Gender | string | null | undefined>(null);
  readonly photoVersion = input<string | null | undefined>(null);
  readonly size = input(40);
  readonly radius = input('50%');
  /** Colours of the initial-letter fallback (each screen keeps its current look). */
  readonly bg = input('var(--lawms-sky)');
  readonly fg = input('#0e2350');
  /** True when the name is already written next to the picture. */
  readonly decorative = input(false);

  protected readonly photoUrl = signal<string | null>(null);
  protected readonly initial = computed(() => (this.name().trim() || '?').slice(0, 1));
  protected readonly defaultUrl = computed(() => {
    const g = this.gender();
    return g === 'male' || g === 'female' ? DEFAULT_AVATARS[g] : null;
  });
  readonly shown = computed<'photo' | 'default' | 'initial'>(() =>
    this.photoUrl() ? 'photo' : this.defaultUrl() ? 'default' : 'initial',
  );

  constructor() {
    effect((onCleanup) => {
      const id = this.userId();
      const version = this.photoVersion();
      const size = photoSizeFor(this.size(), typeof window === 'undefined' ? 1 : window.devicePixelRatio);
      this.photoUrl.set(null);
      if (!id || !version) return;
      let live = true;
      onCleanup(() => (live = false));
      void this.photos.load(id, version, size).then((url) => {
        if (live) this.photoUrl.set(url);
      });
    });
  }
}
