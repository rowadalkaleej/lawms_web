# Rowad Legal · رواد القانونية (lawms_web)

The web app of the Legal Affairs Department of Rowad Alkhaleej Schools. This first feature covers
identity and access: sign-in, password flows, my account and sessions, users, roles and the
permission matrix. The plan is in `rowadalkaleej/lawms_docs` → `docs/backend/01-identity-and-auth/`
(see `06-frontend.md`); the API is `rowadalkaleej/lawms_api`.

## Stack

- Angular 22.3 (standalone components, signals, zoneless), Angular Material 22.3 with the Rowad brand theme
- Arabic (default, RTL) and English, switchable at runtime; DIN Next LT Arabic self-hosted from `public/fonts`
- Vitest for unit tests, Playwright for end-to-end tests against the real API

## Run locally

1. Start the API (`lawms_api`, see its README) on `http://localhost:5180`, with
   `Cors:AllowedOrigins` containing `http://localhost:4200` (the default) and
   `Frontend:ResetPasswordUrl` set to `http://localhost:4200/auth/reset-password`.
2. `npm ci` then `npm start`, and open `http://localhost:4200`.

`ng serve` proxies `/api` to the API (`proxy.conf.json`), so the app and the API share one origin,
as they must in production (03-design §3.6): the refresh cookie is `SameSite=Strict` on `/api/auth`.

The app seeds no data. Create the first roles and users in the database yourself.

## Security rules the code follows

- The access token lives in memory only (`TokenStorage`): never in localStorage, sessionStorage,
  cookies, IndexedDB, URLs or logs. A reload restores the session with one silent refresh.
- Refresh is single-flight in a tab and serialized across tabs (Web Locks), and tabs share the new
  token over a BroadcastChannel, because the API treats reuse of a rotated refresh token as theft.
- Cookie calls send `withCredentials` and the `X-LAWMS-CSRF: 1` header.
- On a 401 the interceptor refreshes once and retries once; a stale permission stamp
  (`permissions_changed`) is handled the same way, so permission changes apply on the next request.
- Permission checks in the UI (`*lawmsHasPermission`, route guards) only hide what the API refuses anyway.
- The production build turns on Angular's `autoCsp` (hash-based `script-src`). Serve the app with
  these headers too: `default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self';
  img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`,
  plus `Referrer-Policy: same-origin` and `X-Content-Type-Options: nosniff`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Dev server on port 4200 with the API proxy |
| `npm run build` | Production build into `dist/lawms-web` |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint (angular-eslint) |
| `npm run e2e` | Playwright end-to-end tests (see below) |
| `npm run gen:permissions` | Regenerate `src/app/core/auth/permissions.ts` from the API catalog |

`gen:permissions` reads `GET /api/permissions` with `LAWMS_API` and `LAWMS_TOKEN`
(a token of a user with `permissions.read`), or a saved catalog with `--file catalog.json`.

## End-to-end tests

They run against the real API and a **throwaway** PostgreSQL database: the setup empties the
identity tables and inserts its own test roles and users.

```bash
# 1. API on :5180 using the throwaway database (raise the per-IP rate limits for the test run)
ConnectionStrings__DefaultConnection="Host=localhost;Database=lawms_e2e;Username=...;Password=..." \
Database__SeedDefaultRoles=false RateLimits__LoginPerIpPerMinute=500 RateLimits__RefreshPerIpPerMinute=500 \
dotnet run --project API --urls http://localhost:5180

# 2. Tests (they start ng serve themselves)
LAWMS_E2E_DB=postgresql://user:pass@localhost:5432/lawms_e2e npm run e2e
```

`psql` must be on the PATH. Set `E2E_CHROMIUM` to use a Chromium binary other than Playwright's own.
The API allows 5 sign-ins per account per minute, so wait a minute between two full runs.
Screenshots of the feature 03 screens (Arabic + English, desktop + phone):
`E2E_SCREENS=/tmp/screens LAWMS_E2E_DB=... npx playwright test e2e/screens.spec.ts`.
Work items (feature 05): the API also needs `Storage__AttachmentsPath` (a throwaway folder), `Storage__AttachmentsMinFreeGb=0`, `Storage__AttachmentsMinFreePercent=0`
and raised `RateLimits__WorkItemWritesPerUserPerMinute` / `RateLimits__AttachmentUploadsPerUserPer10Minutes`; the screenshots
(`e2e/work-item-screens.spec.ts`) make their data through the API at `E2E_API` (default http://localhost:5180).
Inbox (feature 07): also raise `RateLimits__RoutingWritesPerUserPerMinute`; screenshots `e2e/inbox-screens.spec.ts` (run `-g "screens ar"`,
wait a minute, then `-g "screens en"`: the per-account sign-in limit).
Workload & KPIs (feature 08): also raise `RateLimits__KpiWritesPerUserPerMinute` and set `Kpi__CacheEnabled=false` so numbers update at once;
screenshots `e2e/kpi-screens.spec.ts` (same `-g "screens ar"` / `-g "screens en"` split).
Correspondence (feature 10): also raise `RateLimits__CorrespondenceWritesPerUserPerMinute`; screenshots `e2e/correspondence-screens.spec.ts` (same split).
Documents (feature 11): also raise `RateLimits__DocumentWritesPerUserPerMinute`; screenshots `e2e/document-screens.spec.ts` (same split).

## Project layout

```
src/app/
  core/       auth (session, store, interceptor, guards, directives), http, i18n, ui (icons, logo, pattern),
              availability (dialog, chip), lookups (configuration lists store + label pipe)
  layout/     shell: floating sidebar (desktop), navy rail (tablets/foldables), bottom tab bar + "more" sheet (phones); resizable side panel, a bottom sheet on phones (opens a record's full-page route)
  features/   auth (login, forgot, reset, change password), profile (+ availability, my activity),
              admin (users, roles & matrix, job titles), configuration (lists, work item settings), audit (log, detail, settings, supervised activity),
              work-items (list, panel / page, create, close, access, files, archive / delete, deleted records),
              documents (list, add, versions, legal hold, people, sections on records, sending)
  shared/     status pages (403, 404, coming soon)
e2e/          Playwright tests and their test-data setup
tools/        gen-permissions.mjs
```
