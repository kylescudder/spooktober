import { chromium, expect, type FullConfig } from '@playwright/test'
import { mkdir, chmod } from 'node:fs/promises'
import { requireEnv } from './support/env'
import { signIn } from './support/session'

// Signs in the tester and the second viewer through the real sign-in page and
// keeps each browser session in a private storage-state file.
const viewers = [
  { username: 'E2E_USERNAME', password: 'E2E_PASSWORD', file: 'auth.json' },
  {
    username: 'E2E_SECOND_USERNAME',
    password: 'E2E_SECOND_PASSWORD',
    file: 'auth-b.json'
  }
]

export default async function setup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!
  if (!['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname))
    throw new Error('Local e2e server required')
  await mkdir('state/e2e', { recursive: true })
  const browser = await chromium.launch()
  try {
    for (const viewer of viewers) {
      const context = await browser.newContext({ baseURL })
      const page = await context.newPage()
      await signIn(
        page,
        requireEnv(viewer.username),
        requireEnv(viewer.password)
      )
      await page.goto('/profile')
      await expect(
        page.getByRole('button', { name: 'Sign out', exact: true })
      ).toBeVisible()
      const path = `state/e2e/${viewer.file}`
      await context.storageState({ path })
      await chmod(path, 0o600)
      await context.close()
    }
  } finally {
    await browser.close()
  }
}
