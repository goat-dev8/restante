import { defineConfig } from '@playwright/test';

/** Tests that press the real buttons of the built page and move test dollars on the real test network. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 100_000,
  expect: { timeout: 45_000 },
  workers: 3,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: process.env.BASE ?? 'http://localhost:4301',
    channel: process.env.CHANNEL,
    viewport: { width: 1440, height: 900 },
  },
  webServer: process.env.BASE
    ? undefined
    : {
        command: 'npm run build && npm run preview',
        url: 'http://localhost:4301',
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
