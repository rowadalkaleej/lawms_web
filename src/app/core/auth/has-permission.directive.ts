import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthStore } from './auth.store';

abstract class PermissionDirective {
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  protected readonly store = inject(AuthStore);
  private shown: boolean | null = null;

  protected abstract allowed(): boolean;
  protected abstract elseTemplate(): TemplateRef<unknown> | null | undefined;

  constructor() {
    effect(() => {
      const ok = this.allowed();
      const otherwise = this.elseTemplate();
      if (ok === this.shown) return;
      this.shown = ok;
      this.container.clear();
      if (ok) this.container.createEmbeddedView(this.template);
      else if (otherwise) this.container.createEmbeddedView(otherwise);
    });
  }
}

/** `*lawmsHasPermission="P.users.create; else readOnly"` — all listed permissions. */
@Directive({ selector: '[lawmsHasPermission]' })
export class HasPermissionDirective extends PermissionDirective {
  readonly lawmsHasPermission = input.required<string | readonly string[]>();
  readonly lawmsHasPermissionElse = input<TemplateRef<unknown> | null>(null);

  protected allowed(): boolean {
    const value = this.lawmsHasPermission();
    return this.store.hasAll(typeof value === 'string' ? [value] : value);
  }

  protected elseTemplate() {
    return this.lawmsHasPermissionElse();
  }
}

/** `*lawmsHasAnyPermission="[P.permissions.grant, P.permissions.deny]"` — at least one. */
@Directive({ selector: '[lawmsHasAnyPermission]' })
export class HasAnyPermissionDirective extends PermissionDirective {
  readonly lawmsHasAnyPermission = input.required<readonly string[]>();
  readonly lawmsHasAnyPermissionElse = input<TemplateRef<unknown> | null>(null);

  protected allowed(): boolean {
    return this.store.hasAny(this.lawmsHasAnyPermission());
  }

  protected elseTemplate() {
    return this.lawmsHasAnyPermissionElse();
  }
}
