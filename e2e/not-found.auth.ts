import { expect, test } from '@playwright/test'

// A signed-in viewer at an unknown address gets a 404 with Spooktober's own
// page, and its link leads back to this year's watchlist.
test('a signed-in viewer at an unknown page gets a 404 and a way back to the watchlist', async ({
  page
}) => {
  const response = await page.goto('/no-such-page')
  expect(response?.status()).toBe(404)
  await expect(
    page.getByRole('heading', { name: 'This page has wandered off.' })
  ).toBeVisible()
  await page.getByRole('link', { name: 'Back to our film nights' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('heading', {
      name: `Our ${new Date().getFullYear()} line-up`
    })
  ).toBeVisible()
})
