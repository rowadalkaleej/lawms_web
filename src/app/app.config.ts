import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthSession } from './core/auth/auth.session';
import { problemInterceptor } from './core/http/problem.interceptor';
import { LanguageService } from './core/i18n/language.service';
import { LawmsPaginatorIntl } from './core/i18n/paginator-intl';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    // authInterceptor is outer: it sees ApiError from problemInterceptor and retries once after a refresh.
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, problemInterceptor])),
    { provide: MatPaginatorIntl, useClass: LawmsPaginatorIntl },
    // Texts of the starting language (lazy chunk) before anything renders.
    provideAppInitializer(() => inject(LanguageService).ready()),
    // Restore the session from the refresh cookie before the first route guard runs.
    provideAppInitializer(() => inject(AuthSession).restore()),
  ],
};
