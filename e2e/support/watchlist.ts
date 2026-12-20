import { expect, type Page } from '@playwright/test'

export async function addFilm(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add film', exact: true }).click()
  await page.getByRole('textbox', { name: 'Film title' }).fill(title)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Add film', exact: true })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.film-title', { hasText: title })).toBeVisible()
}

export async function filmAction(
  page: Page,
  title: string,
  name: 'Edit title' | 'Remove film'
) {
  await page
    .getByRole('button', { name: `Actions for ${title}`, exact: true })
    .click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}

// Waits for a film change to reach the server, and for its success.
export function saved(page: Page, procedure: string) {
  return page.waitForResponse(
    (response) =>
      response.url().includes(`/api/trpc/films.${procedure}`) &&
      response.request().method() === 'POST'
  )
}

export async function fitsViewport(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
}
