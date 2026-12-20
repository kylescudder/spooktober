import { expect, test } from '@playwright/test'
import { setEmailVerified } from './support/db'
import { requireEnv } from './support/env'
import { signIn } from './support/session'
import { addFilm } from './support/watchlist'

// Access is re-checked on every request. Runs on desktop only
// (playwright.auth.config.ts); years 2611+ belong to this file. Refusing
// sign-in for addresses outside the allowlist is in sign-in-form.auth.ts.
test('an invited viewer whose email stops being verified loses access mid-session', async ({
  browser,
  baseURL
}) => {
  const year = 2611
  const email = requireEnv('E2E_REVOCABLE_USERNAME')
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] }
  })
  try {
    const page = await context.newPage()
    await signIn(page, email, requireEnv('E2E_REVOCABLE_PASSWORD'))
    // Invited viewers have no reason to see the access-denied page.
    await page.goto('/access-denied')
    await expect(page).toHaveURL(/\/$/)
    await page.goto(`/?year=${year}`)
    await addFilm(page, 'Before revocation')

    await setEmailVerified(email, false)
    try {
      // The open page's next save is refused.
      await page
        .getByRole('checkbox', {
          name: 'Mark Before revocation as watched',
          exact: true
        })
        .click()
      await expect(page.locator('.save-error')).toContainText(
        'This watchlist is private to Kyle and Rhiann.'
      )
      const api = await context.request.get(
        `/api/trpc/films.list?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { year } }))}`
      )
      expect(api.status()).toBe(403)
      expect(await api.json()).toEqual({
        error: 'This watchlist is private to Kyle and Rhiann.'
      })

      await page.reload()
      await expect(page).toHaveURL(/\/access-denied$/)
      await expect(
        page.getByRole('heading', { name: 'This is our little film club.' })
      ).toBeVisible()
      await expect(page.getByText('Before revocation')).toHaveCount(0)
      await page.screenshot({
        path: 'artifacts/e2e/watchlist/desktop-access-denied.png',
        animations: 'disabled',
        fullPage: true
      })

      await page
        .getByRole('button', { name: 'Use another account', exact: true })
        .click()
      await expect(page).toHaveURL(/\/auth\/sign-in/)
      await page.goto('/access-denied')
      await expect(page).toHaveURL(/\/auth\/sign-in/)
    } finally {
      await setEmailVerified(email, true)
    }
  } finally {
    await context.close()
  }
})
