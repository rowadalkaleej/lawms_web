import { Pipe, PipeTransform, inject } from '@angular/core';
import { LanguageService } from './language.service';

/** `{{ 'auth.login.title' | t }}` — impure so it follows the language signal. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(key: string, params?: Record<string, string | number>): string {
    return this.language.t(key, params);
  }
}
