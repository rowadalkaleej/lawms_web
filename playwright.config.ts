import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the real API (06-frontend §12). Start the API first with a throwaway
 * database, then: LAWMS_E2E_DB=postgresql://... npm run e2e. See README "End-to-end tests".
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:4200',
    locale: 'ar-SA',
    trace: 'off',
    // A fake camera for "Take photo" (feature 02 revision 1); the permission prompt is answered by the context.
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
      ...(process.env['E2E_CHROMIUM'] ? { executablePath: process.env['E2E_CHROMIUM'] } : {}),
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx ng serve --port 4200',
    url: 'http://localhost:4200',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
