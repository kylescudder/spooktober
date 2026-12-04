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

test('an address that is no longer allowed cannot sign in, even with the right password', async ({
  browser,
  baseURL
}, info) => {
  test.skip(
    !process.env.E2E_OUTSIDER_USERNAME,
    'Requires the seeded outsider account'
  )
  // A separate rate-limit bucket, so this sign-in does not spend the budget
  // the other sign-in tests share.
  const context = await browser.newContext({
    baseURL,
    viewport: info.project.use.viewport,
    extraHTTPHeaders: {
      'cf-connecting-ip':
        info.project.name === 'desktop' ? '192.0.2.30' : '192.0.2.31'
    },
    storageState: { cookies: [], origins: [] }
  })
  try {
    const page = await context.newPage()
    await page.goto('/auth/sign-in?redirectTo=%2Fprofile')
    await page.locator('#email').fill(process.env.E2E_OUTSIDER_USERNAME!)
    await page.locator('#password').fill(process.env.E2E_OUTSIDER_PASSWORD!)
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(
      page.getByText('This account does not have access.')
    ).toBeVisible()
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    await page.screenshot({
      path: info.outputPath('former-member-refused.png'),
      fullPage: true
    })
    expect(
      (await context.cookies()).some((c) => c.name.includes('session_token'))
    ).toBe(false)
    expect((await page.request.get('/api/trpc/films.list')).status()).toBe(401)
    await page.goto('/profile')
    await expect(page).toHaveURL(/\/auth\/sign-in/)
  } finally {
    await context.close()
  }
})
