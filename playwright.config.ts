import { defineConfig, devices } from '@playwright/test';

/**
 * Runs in WebKit, Safari's engine, as an iPhone 17. The viewport is what an
 * installed app gets: the whole screen below the status bar.
 */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/build.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // GitHub's machines are slower and less steady than a Mac on a desk.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    ...devices['iPhone 17'],
    viewport: { width: 402, height: 812 },
    // Away from UTC, so stored and displayed times cannot be confused.
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
  },
});
