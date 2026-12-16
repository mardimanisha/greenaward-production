import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests. They use the console's role preview (sample data, no sign-in) and the portal's public pages, so
 * they need no accounts or passwords. Start the console (3000) and portal (3001) dev servers first, or let
 * Playwright start them. E2E_CHANNEL picks the browser: msedge (default, already on Windows), chrome, or
 * "bundled" for Playwright's own Chromium (`npx playwright install chromium`, needed on Linux CI).
 */
const channel = process.env.E2E_CHANNEL ?? 'msedge';
const CONSOLE = process.env.E2E_CONSOLE_URL ?? 'http://localhost:3000';
const PORTAL = process.env.E2E_PORTAL_URL ?? 'http://localhost:3001';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    ...(channel === 'bundled' ? {} : { channel }),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'console', testMatch: /console\..*spec\.ts/, use: { baseURL: CONSOLE } },
    { name: 'portal', testMatch: /portal\..*spec\.ts/, use: { baseURL: PORTAL } },
  ],
  webServer: [
    { command: 'npm run dev --workspace @gaf/web', cwd: '../..', url: `${CONSOLE}/sign-in/`, reuseExistingServer: true, timeout: 180_000 },
    { command: 'npm run dev --workspace @gaf/portal', cwd: '../..', url: `${PORTAL}/sign-in/`, reuseExistingServer: true, timeout: 180_000 },
  ],
});
