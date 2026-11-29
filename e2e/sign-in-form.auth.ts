import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

// Covers the shared auth form (TanStack Form validation and server-error
// handling) on the sign-in page. Runs signed out.
test.use({ storageState: { cookies: [], origins: [] } })

test('an empty sign-in form focuses the first missing field instead of signing in', async ({
  page
}) => {
  await page.goto('/auth/sign-in')
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.locator('#email')).toBeFocused()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
})

test('a wrong password keeps the visitor on sign-in with an error', async ({
  page
}) => {
  test.skip(!process.env.E2E_USERNAME, 'Requires the seeded test account')
  await page.goto('/auth/sign-in')
  await page.locator('#email').fill(process.env.E2E_USERNAME!)
  await page.locator('#password').fill(`wrong-${randomUUID()}`)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/sign-in/)
  await expect(page.locator('#password')).toBeVisible()
})
