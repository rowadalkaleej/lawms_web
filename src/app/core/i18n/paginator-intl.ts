import { Injectable, effect, inject } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { LanguageService } from './language.service';

/** Paginator labels in the current language. */
@Injectable()
export class LawmsPaginatorIntl extends MatPaginatorIntl {
  private readonly language = inject(LanguageService);

  constructor() {
    super();
    effect(() => {
      const t = (k: string) => this.language.t(k);
      this.language.lang();
      this.itemsPerPageLabel = t('paginator.perPage');
      this.nextPageLabel = t('paginator.next');
      this.previousPageLabel = t('paginator.previous');
      this.firstPageLabel = t('paginator.first');
      this.lastPageLabel = t('paginator.last');
      this.changes.next();
    });
  }

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    if (length === 0) return this.language.t('paginator.none');
    const from = page * pageSize + 1;
    return this.language.t('users.range', { from, to: Math.min((page + 1) * pageSize, length), total: length });
  };
}
