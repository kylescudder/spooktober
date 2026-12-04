import { defineConfig } from '@playwright/test'

// Session-ending and access-revoking tests change server state for one
// account, so they run once (desktop) rather than once per viewport.
const desktopOnly = ['**/session.auth.ts', '**/access.auth.ts']

export default defineConfig({
  globalSetup: './e2e/setup.ts',
  testDir: './e2e',
  testMatch: '**/*.auth.ts',
  workers: 1,
  fullyParallel: false,
  // A committed test.only would silently drop the rest of the suite.
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'state/e2e/results.json' }],
    ['html', { outputFolder: 'state/e2e/playwright-report', open: 'never' }]
  ],
  outputDir: 'state/e2e/test-results',
  use: {
    baseURL: process.env.E2E_BASE_URL,
    storageState: 'state/e2e/auth.json',
    // Sign-in steps fill passwords, so no traces are recorded.
    trace: 'off',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 } },
      testIgnore: desktopOnly
    }
  ],
  webServer: {
    command: 'bun run start',
    url: process.env.E2E_BASE_URL!,
    reuseExistingServer: false
  }
})
