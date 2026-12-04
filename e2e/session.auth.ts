import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { expireSession } from './support/db'
import { requireEnv } from './support/env'
import { sessionCookie, sessionToken, signIn } from './support/session'
import { addFilm } from './support/watchlist'

// Signed-out, ended and forged sessions against the production server. Runs on
// desktop only (playwright.auth.config.ts); years 2601+ belong to this file.
const signedOut = { cookies: [], origins: [] }
const listUrl = (year: number) =>
  `/api/trpc/films.list?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { year } }))}`
const addFilmRequest = (
  request: APIRequestContext,
  title: string,
  year: number,
  headers: Record<string, string> = {}
) =>
  request.post('/api/trpc/films.add?batch=1', {
    headers: {
      'content-type': 'application/json',
      'x-spooktober-request': '1',
      ...headers
    },
    data: JSON.stringify({ 0: { id: randomUUID(), title, year } })
  })

async function expectSignedOutApi(request: APIRequestContext, year: number) {
  const response = await request.get(listUrl(year))
  expect(response.status()).toBe(401)
  expect(response.headers()['cache-control']).toBe('private, no-store')
  expect(await response.json()).toEqual({
    error: 'Please sign in to view the watchlist.'
  })
}

test('signed-out visitors are sent to sign-in and cannot read or change films through pages, the API or server functions', async ({
  page,
  browser,
  baseURL
}) => {
  const year = 2601
  await page.goto(`/?year=${year}`)
  await addFilm(page, 'Private film')

  // Capture the server function the page calls to load a year it has not
  // rendered yet. The picker lists the opened year and those before it.
  await page.goto(`/?year=${year + 1}`)
  await expect(page.getByText('Our first fright is waiting.')).toBeVisible()
  const serverFunction = page.waitForRequest((request) =>
    request.url().includes('/_serverFn/')
  )
  await page
    .getByRole('combobox', { name: 'Watchlist year' })
    .selectOption(String(year))
  await expect(page.locator('.film-title')).toHaveText(['Private film'])
  const loader = await serverFunction
  const loaderUrl = loader.url()
  // Replay the browser's own request headers; each context adds its cookies.
  const loaderHeaders = Object.fromEntries(
    Object.entries(await loader.allHeaders()).filter(
      ([name]) => name !== 'cookie' && !name.startsWith(':')
    )
  )
  // Signed in, the same request returns the film, so the replay is meaningful.
  expect(
    await (await page.request.get(loaderUrl, { headers: loaderHeaders })).text()
  ).toContain('Private film')
  expect(await (await page.request.get(listUrl(year))).text()).toContain(
    'Private film'
  )

  const context = await browser.newContext({ baseURL, storageState: signedOut })
  try {
    const visitor = await context.newPage()
    for (const path of ['/', `/?year=${year}`]) {
      await visitor.goto(path)
      await expect(visitor).toHaveURL(/\/auth\/sign-in/)
      await expect(visitor.locator('#password')).toBeVisible()
    }
    await expect(visitor.getByText('Private film')).toHaveCount(0)

    const replay = await context.request.get(loaderUrl, {
      headers: loaderHeaders,
      maxRedirects: 0
    })
    // TanStack Start answers with the loader's redirect to sign-in, not films.
    expect(await replay.text()).not.toContain('Private film')
    expect(await replay.json()).toMatchObject({
      href: '/auth/sign-in',
      isSerializedRedirect: true
    })
    expect(replay.headers()['cache-control']).toBe('private, no-store')
    await expectSignedOutApi(context.request, year)
    const write = await addFilmRequest(context.request, 'Signed-out film', year)
    expect(write.status()).toBe(401)
  } finally {
    await context.close()
  }
  await page.reload()
  await expect(page.locator('.film-title')).toHaveText(['Private film'])
})

test('a forged session cookie is treated as signed out', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext({ baseURL, storageState: signedOut })
  try {
    await context.addCookies([
      {
        name: sessionCookie,
        value: `${randomUUID()}.${randomUUID()}`,
        url: baseURL!
      }
    ])
    const page = await context.newPage()
    await page.goto('/')
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    await expectSignedOutApi(context.request, 2602)
  } finally {
    await context.close()
  }
})

test('signing out from Profile ends only that session, for pages and the API', async ({
  page,
  browser,
  baseURL
}) => {
  const context = await browser.newContext({ baseURL, storageState: signedOut })
  try {
    const viewer = await context.newPage()
    await signIn(viewer, requireEnv('E2E_USERNAME'), requireEnv('E2E_PASSWORD'))
    const before = await context.storageState()
    await viewer.goto('/profile')
    await viewer.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(viewer).toHaveURL(/\/auth\/sign-in/)
    await viewer.goto('/profile')
    await expect(viewer).toHaveURL(/\/auth\/sign-in/)

    // Replaying the old cookie no longer works.
    const replay = await browser.newContext({ baseURL, storageState: before })
    try {
      await expectSignedOutApi(replay.request, 2603)
    } finally {
      await replay.close()
    }
  } finally {
    await context.close()
  }
  // The tester's other session is unaffected.
  await page.goto('/?year=2603')
  await expect(
    page.getByRole('heading', { name: 'Our 2603 line-up' })
  ).toBeVisible()
})

test('an expired session stops saving and sends the viewer back to sign-in', async ({
  page,
  browser,
  baseURL
}) => {
  const year = 2604
  const context = await browser.newContext({ baseURL, storageState: signedOut })
  try {
    const viewer = await context.newPage()
    await signIn(viewer, requireEnv('E2E_USERNAME'), requireEnv('E2E_PASSWORD'))
    await viewer.goto(`/?year=${year}`)
    await addFilm(viewer, 'Before expiry')

    await expireSession(await sessionToken(context))
    await viewer.getByRole('button', { name: 'Add film', exact: true }).click()
    await viewer
      .getByRole('textbox', { name: 'Film title' })
      .fill('After expiry')
    await viewer
      .getByRole('dialog')
      .getByRole('button', { name: 'Add film', exact: true })
      .click()
    await expect(viewer.getByRole('dialog').getByRole('alert')).toContainText(
      'Please reload the page to sign in again.'
    )
    await viewer.reload()
    await expect(viewer).toHaveURL(/\/auth\/sign-in/)
    await expectSignedOutApi(context.request, year)
  } finally {
    await context.close()
  }
  await page.goto(`/?year=${year}`)
  await expect(page.locator('.film-title')).toHaveText(['Before expiry'])
})

test('film changes from another site, or without the page’s request header, are refused even when signed in', async ({
  page
}) => {
  const year = 2605
  const control = await addFilmRequest(page.request, 'Same-site film', year)
  expect(control.status()).toBe(200)

  const missingHeader = await page.request.post('/api/trpc/films.add?batch=1', {
    headers: { 'content-type': 'application/json' },
    data: JSON.stringify({
      0: { id: randomUUID(), title: 'No header film', year }
    })
  })
  expect(missingHeader.status()).toBe(403)
  expect(await missingHeader.json()).toEqual({
    error: 'This request is not allowed. Please use the watchlist page.'
  })
  const foreign = await addFilmRequest(page.request, 'Foreign film', year, {
    origin: 'https://attacker.example'
  })
  expect(foreign.status()).toBe(403)
  const notJson = await addFilmRequest(page.request, 'Text film', year, {
    'content-type': 'text/plain'
  })
  expect(notJson.status()).toBe(415)

  await page.goto(`/?year=${year}`)
  await expect(page.locator('.film-title')).toHaveText(['Same-site film'])
})
