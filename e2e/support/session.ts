import { expect, type BrowserContext, type Page } from '@playwright/test'
import { resetSignInBudget } from './db'

export const sessionCookie = 'spooktober-auth.session_token'

// Signs in through the real password form, as a person would.
export async function signIn(page: Page, email: string, password: string) {
  await resetSignInBudget()
  await page.goto('/auth/sign-in')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/'))
}

// The session token Better Auth stores in PostgreSQL. The cookie holds the
// token and its signature.
export async function sessionToken(context: BrowserContext) {
  const cookie = (await context.cookies()).find(
    (item) => item.name === sessionCookie
  )
  expect(cookie, 'signed-in session cookie').toBeTruthy()
  return decodeURIComponent(cookie!.value).split('.')[0]!
}
