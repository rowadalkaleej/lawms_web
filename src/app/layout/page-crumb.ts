import { Injectable, signal } from '@angular/core';

/** Optional last breadcrumb a page can set, e.g. the user's name on a user's full page. Cleared on every navigation. */
@Injectable({ providedIn: 'root' })
export class PageCrumb {
  readonly extra = signal('');
}
