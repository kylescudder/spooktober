import { defineConfig } from '@playwright/test'

// Session-ending and access-revoking tests change server state for one
// account, so they run once (desktop) rather than once per viewport.
const desktopOnly = ['**/session.auth.ts', '**/access.auth.ts']
// E2E_EVIDENCE=1 keeps a screenshot and video of every test for PR evidence.
// Videos include in-test sign-ins, so they stay local and are never uploaded.
const evidence = process.env.E2E_EVIDENCE === '1'
const desktop = { width: 1280, height: 800 }
const mobile = { width: 390, height: 844 }
const recording = (size: { width: number; height: number }) =>
  evidence ? { mode: 'on' as const, size } : ('off' as const)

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
    screenshot: evidence ? 'on' : 'only-on-failure'
  },
  projects: [
    {
      name: 'desktop',
      use: { viewport: desktop, video: recording(desktop) }
    },
    {
      name: 'mobile',
      use: { viewport: mobile, video: recording(mobile) },
      testIgnore: desktopOnly
    }
  ],
  webServer: {
    command: 'bun run start',
    url: process.env.E2E_BASE_URL!,
    reuseExistingServer: false
  }
})
