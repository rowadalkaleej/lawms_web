import { Pipe, PipeTransform, inject } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import { LookupsStore } from './lookups.store';

/** `{{ item.category | lookupLabel: 'work_item_categories' }}`; impure so it follows the language and list updates. */
@Pipe({ name: 'lookupLabel', pure: false })
export class LookupLabelPipe implements PipeTransform {
  private readonly store = inject(LookupsStore);
  private readonly language = inject(LanguageService);

  transform(code: string | null | undefined, listKey: string): string {
    this.language.lang();
    return this.store.label(listKey, code);
  }
}
