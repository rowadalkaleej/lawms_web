import { Injectable, Type, inject, signal } from '@angular/core';
import { NavigationStart, Params, Router } from '@angular/router';
import { filter } from 'rxjs';

export interface SidePanelRequest {
  /** The component shown in the panel; it gets `inputs` like a routed page gets its params. */
  component: Type<unknown>;
  inputs?: Record<string, unknown>;
  /** Translation key of the panel's accessible name and heading. */
  title: string;
  /** The route of the same record as a full page: the square button, or dragging to the far edge, navigates here. */
  fullPageUrl: readonly unknown[];
  /** Query string of that page, e.g. the letter a reply answers. */
  fullPageQuery?: Params;
  /** Called when the user closes the panel (not when it turns into the full page). */
  onClose?: () => void;
}

/**
 * One side panel at a time, opened from the side opposite the sidebar. Any navigation closes it, so the
 * full-page route of the record replaces the panel (and the panel never outlives the page that opened it).
 */
@Injectable({ providedIn: 'root' })
export class SidePanel {
  private readonly router = inject(Router);
  private readonly _current = signal<SidePanelRequest | null>(null);
  readonly current = this._current.asReadonly();

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationStart)).subscribe(() => this._current.set(null));
  }

  open(request: SidePanelRequest): void {
    this._current.set(request);
  }

  close(): void {
    const current = this._current();
    if (!current) return;
    this._current.set(null);
    current.onClose?.();
  }

  /** Swap the panel for the record's own page: same URL as a deep link, works with reload and back. */
  openFullPage(): void {
    const current = this._current();
    if (current) void this.router.navigate([...current.fullPageUrl], { queryParams: current.fullPageQuery });
  }

  isOpen(input: string, value: unknown): boolean {
    return this._current()?.inputs?.[input] === value;
  }
}
