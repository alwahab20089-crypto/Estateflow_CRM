import { defineConfig, devices } from '@playwright/test';

/** The stack is started by run.sh (or the CI job); these tests only talk to it over HTTP and, for seeding, MongoDB. */
export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // One shared database and one ordered journey: tests depend on each other, so nothing runs in parallel.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8090',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});