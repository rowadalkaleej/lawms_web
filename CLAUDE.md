# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Angular 22 client of LAWMS ("Rowad Legal"): standalone components, signals, zoneless, Angular Material with
the Rowad brand theme. Arabic is the default language (RTL), English is switchable at runtime. The API is
`lawms_api`; the plans are in `lawms_docs/docs/backend/NN-<feature>/` (`06-frontend.md` is the client part).
Comments cite them as `06-frontend §5`, `03-design §3.6`.

## Commands

```bash
npm ci
npm start                                   # ng serve on :4200, proxies /api and /hubs to http://localhost:5180
npm run lint
npm test -- --watch=false                   # Vitest through ng test
npx ng test --watch=false --include src/app/core/auth/auth.session.spec.ts   # one spec file
npx ng test --watch=false --filter 'i18n'   # by suite / test name (regular expression)
npm run build
npm run gen:permissions                     # regenerate src/app/core/auth/permissions.ts from the API catalog
```

`gen:permissions` needs a running API and `LAWMS_TOKEN` (an access token with `permissions.read`), or
`-- --file catalog.json` with a saved `GET /api/permissions` response.

CI runs lint, unit tests and build. Formatting is Prettier (`printWidth` 100, single quotes).

End-to-end tests (`npm run e2e`, Playwright) are not in CI. They need the real API on `:5180` with a
**throwaway** PostgreSQL database (`LAWMS_E2E_DB`; the setup empties the identity tables), `psql` on the
PATH, and raised API rate limits; each feature adds a few settings, listed in the README. The API allows 5
sign-ins per account per minute, so wait a minute between two full runs. One spec:
`LAWMS_E2E_DB=... npx playwright test e2e/tasks.spec.ts`. The `*-screens.spec.ts` files only take
screenshots (Arabic + English, desktop + phone) into `E2E_SCREENS`.

## Architecture

- `src/app/core`: cross-feature services. `auth/` holds the session (`AuthSession`), the signal store,
  guards, the `*lawmsHasPermission` directive and the generated permission constants `P`. `i18n/` holds
  `ar.json` / `en.json` and the translate pipe; `lookups/` the configuration lists; `notifications/` the
  store and the SignalR connection.
- `src/app/layout`: the shell (sidebar on desktop, rail on tablets, bottom tab bar on phones) and `nav.ts`,
  the single list of menu items with their permissions.
- `src/app/features/<feature>`: lazy-loaded screens. The larger features share one layout: `data/` (`*.api.ts`
  over `HttpClient`, models, a root store), `list/`, `create/`, `detail/`, `dialogs/`, `shared/`, and `record/`
  for the section shown inside other records' pages.
- `src/app/testing`: shared fixtures and fakes for unit tests.

Things that span several files:

- **Session**: the access token lives in memory only (`TokenStorage`), never in any browser storage. A reload
  restores the session with one silent refresh in an app initializer, before the first guard runs. Refresh is
  single-flight in a tab, serialized across tabs with Web Locks, and the new token is shared over a
  BroadcastChannel, because the API treats reuse of a rotated refresh token as theft.
- **Interceptors** (`app.config.ts`): `authInterceptor` is outer, `problemInterceptor` inner. The inner one
  turns ProblemDetails into `ApiError` (with the API's `code`); the outer one refreshes once and retries once
  on a 401 or a stale permission stamp (`permissions_changed`). Cookie calls send `withCredentials` and
  `X-LAWMS-CSRF: 1`.
- **Routes and menu**: `app.routes.ts` builds a "coming soon" placeholder for every `NAV` item whose route is
  not in the `BUILT` set. A new screen needs its route, its `NAV` entry and its path added to `BUILT`.
  Record pages (`tasks/:reference`, …; not `inbox/:reference`) carry no permission guard, because a
  person assigned to a restricted record may open it without the module's read permission. The list routes
  therefore need `pathMatch: 'full'`, or their guard would close the record pages too.
- **Permissions**: UI checks only hide what the API refuses anyway. `permissions.ts` is generated; never edit
  it by hand.
- **Actions**: records come with `allowedActions` from the API. Show buttons from that list; do not re-implement
  the rules here.
- **Errors**: `errorMessage()` shows `errors.<code>` for the API's error `code`, so a new API error code needs a
  text in both languages. `fieldErrors()` maps validation messages to form fields.
- **Side panel**: `SidePanel` (`layout/side-panel`) shows a record's component beside the list, one at a time;
  the same component is also a full-page route. Any navigation closes the panel.
- **Texts**: every user-visible string is a key in both `ar.json` and `en.json`; `i18n-parity.spec.ts` fails
  when keys or `{placeholders}` differ. Translations load as a lazy chunk per language. Check layouts in RTL.
- **Same origin**: the app and the API must share one origin (dev proxy, one reverse proxy in production),
  since the refresh cookie is `SameSite=Strict`. The production build uses Angular `autoCsp`, so no inline
  scripts.
