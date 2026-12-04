import { defineConfig, devices } from '@playwright/test'

// Run with `bun run test:e2e`, which provisions the database and free ports.
const required = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set; run bun run test:e2e.`)
  return value
}
const port = Number(required('E2E_PORT'))
const fixturePort = Number(required('E2E_FIXTURE_PORT'))
const databaseUrl = required('E2E_DATABASE_URL')

export default defineConfig({
  testDir: './e2e',
  outputDir: 'artifacts/tanstack-migration/test-results',
  // A committed test.only would silently drop the rest of the suite.
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'artifacts/tanstack-migration/results.json' }],
    [
      'html',
      {
        outputFolder: 'artifacts/tanstack-migration/playwright-report',
        open: 'never'
      }
    ]
  ],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' }
    }
  ],
  webServer: [
    {
      command: 'bun run start',
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: false,
      env: {
        HOST: '127.0.0.1',
        PORT: String(port),
        PUBLIC_URL: '',
        AUTH_ALLOWED_EMAILS: '',
        DATABASE_URL: databaseUrl
      }
    },
    {
      // A separate, test-only host for the production watchlist route. There is
      // no authentication bypass or fixture route in the application build.
      command:
        'bunx --no-install vite --config e2e/fixtures/watchlist/vite.config.ts',
      url: `http://127.0.0.1:${fixturePort}`,
      reuseExistingServer: false
    }
  ]
})
