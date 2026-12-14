import { DestroyRef, Injectable, Signal, inject, signal } from '@angular/core';

/** Phones: bottom tab bar, the side panel becomes a bottom sheet. */
export const PHONE_MAX = 700;
/** Tablets and open foldables: a navigation rail instead of the full sidebar. */
export const RAIL_MAX = 1100;

/** Which shell layout fits the window (design R1). Follows the window as it is resized or rotated. */
@Injectable({ providedIn: 'root' })
export class Viewport {
  private readonly destroyRef = inject(DestroyRef);
  readonly phone = this.watch(`(max-width: ${PHONE_MAX}px)`);
  readonly rail = this.watch(`(min-width: ${PHONE_MAX + 1}px) and (max-width: ${RAIL_MAX}px)`);

  private watch(query: string): Signal<boolean> {
    const list = typeof matchMedia === 'function' ? matchMedia(query) : null;
    const value = signal(list?.matches ?? false);
    if (list) {
      const listener = (e: MediaQueryListEvent) => value.set(e.matches);
      list.addEventListener('change', listener);
      this.destroyRef.onDestroy(() => list.removeEventListener('change', listener));
    }
    return value.asReadonly();
  }
}
