import { defineConfig, devices } from '@playwright/test';

const port = 3210;

/**
 * Browser tests run against the built app, in the Chrome that is already installed. Build first:
 * `pnpm build && pnpm e2e`. Each test opens its own demo company, so they cannot disturb each other.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    // The time of Cairo is what the company sees, wherever the test runs.
    timezoneId: 'America/New_York',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testIgnore: '**/phone.e2e.ts' },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' }, testMatch: '**/phone.e2e.ts' },
  ],
  webServer: {
    command: `next start --port ${port}`,
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    // A fixed day, a database that is gone afterwards, and no limits on how many demos one address may open.
    env: { RUKN_TODAY: '2026-12-30', RUKN_DATA: 'memory://', RUKN_NO_LIMITS: 'true' },
  },
});
