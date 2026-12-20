import { expect, test, type TestInfo } from '@playwright/test'
import { addFilm, filmAction, fitsViewport, saved } from './support/watchlist'

// Signed-in journeys against the production server, real Better Auth session
// and PostgreSQL. Each test owns a block of ten years per viewport, so tests
// never share a list.
const season = (info: TestInfo, block: number) =>
  (info.project.name === 'desktop' ? 2400 : 2500) + block * 10

test('films can be added, ticked, renamed and removed, and every change survives reload', async ({
  page
}, info) => {
  const year = season(info, 1)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`/?year=${year}`)
  await expect(
    page.getByRole('heading', { name: `Our ${year} line-up` })
  ).toBeVisible()
  await expect(page.getByText('Our first fright is waiting.')).toBeVisible()
  await expect(page.locator('.progress-copy')).toContainText(
    '0 of 0 films watched'
  )

  // A blank title is refused without closing the dialog or saving.
  await page.getByRole('button', { name: 'Add film', exact: true }).click()
  const title = page.getByRole('textbox', { name: 'Film title' })
  await title.fill('   ')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Add film', exact: true })
    .click()
  await expect(title).toHaveAttribute('aria-invalid', 'true')
  await expect(
    page.getByText('Enter a film title between 1 and 200 characters.', {
      exact: true
    })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  // Until its closing animation ends, the dialog hides the page from the
  // accessibility tree, so "Add film" would find its submit button instead.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Our first fright is waiting.')).toBeVisible()

  await addFilm(page, 'The Thing')
  await addFilm(page, 'Alien')
  await addFilm(page, 'Halloween')
  const ticked = saved(page, 'setWatched')
  await page
    .getByRole('checkbox', { name: 'Mark The Thing as watched', exact: true })
    .click()
  expect((await ticked).ok()).toBe(true)
  await expect(page.locator('.progress-copy')).toContainText(
    '1 of 3 films watched'
  )

  await filmAction(page, 'The Thing', 'Edit title')
  await expect(title).toHaveValue('The Thing')
  await title.fill('The Thing (1982)')
  const edited = saved(page, 'edit')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  expect((await edited).ok()).toBe(true)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.film-title')).toHaveText([
    'The Thing (1982)',
    'Alien',
    'Halloween'
  ])
  await expect(
    page.getByRole('checkbox', {
      name: 'Mark The Thing (1982) as unwatched',
      exact: true
    })
  ).toBeChecked()

  // Cancelling a removal keeps the film; confirming removes it for good.
  await filmAction(page, 'Alien', 'Remove film')
  await expect(page.getByRole('dialog')).toContainText('Remove “Alien”')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.locator('.film-row')).toHaveCount(3)
  await filmAction(page, 'Alien', 'Remove film')
  const removed = saved(page, 'remove')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Remove film', exact: true })
    .click()
  expect((await removed).ok()).toBe(true)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.film-title')).toHaveText([
    'The Thing (1982)',
    'Halloween'
  ])
  await expect(page.locator('.film-number')).toHaveText(['01', '02'])
  await expect(page.locator('.film-row').nth(1)).toContainText('Up next')
  await expect(page.locator('.progress-copy')).toContainText(
    '1 of 2 films watched'
  )
  await expect(page.locator('.save-status')).toHaveText('Saved for both of us')
  await fitsViewport(page)
  await page.screenshot({
    path: `artifacts/e2e/watchlist/${info.project.name}-journey.png`,
    animations: 'disabled',
    fullPage: true
  })
  expect(errors).toEqual([])
})

test('films can be reordered by dragging and by keyboard, and the order survives reload', async ({
  page
}, info) => {
  const year = season(info, 2)
  await page.goto(`/?year=${year}`)
  await addFilm(page, 'Suspiria')
  await addFilm(page, 'Candyman')
  await addFilm(page, 'Hereditary')

  // Drag Hereditary above Suspiria with the mouse.
  const handle = page.getByRole('button', {
    name: 'Reorder Hereditary',
    exact: true
  })
  const from = (await handle.boundingBox())!
  const to = (await page
    .getByRole('button', { name: 'Reorder Suspiria', exact: true })
    .boundingBox())!
  const reordered = saved(page, 'reorder')
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - 10)
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 4, {
    steps: 12
  })
  await page.mouse.up()
  expect((await reordered).ok()).toBe(true)
  await page.reload()
  await expect(page.locator('.film-title')).toHaveText([
    'Hereditary',
    'Suspiria',
    'Candyman'
  ])

  // Move Candyman up one place with the keyboard.
  await page
    .getByRole('button', { name: 'Reorder Candyman', exact: true })
    .focus()
  // The keyboard sensor attaches its movement listener on the next task.
  await page.keyboard.press('Space', { delay: 100 })
  await expect(page.locator('.film-row.is-dragging')).toContainText('Candyman')
  await page.keyboard.press('ArrowUp', { delay: 100 })
  const moved = saved(page, 'reorder')
  await page.keyboard.press('Space')
  expect((await moved).ok()).toBe(true)
  await page.reload()
  await expect(page.locator('.film-title')).toHaveText([
    'Hereditary',
    'Candyman',
    'Suspiria'
  ])
  await expect(page.locator('.film-number')).toHaveText(['01', '02', '03'])
})

test('a year link is rendered by the server and each year keeps its own list', async ({
  page
}, info) => {
  const year = season(info, 3)
  await page.goto(`/?year=${year - 1}`)
  await addFilm(page, 'Last season film')
  await page.goto(`/?year=${year}`)
  await addFilm(page, 'This season film')

  // The server-rendered page already contains the selected year's films.
  const html = await (await page.request.get(`/?year=${year}`)).text()
  expect(html).toContain('This season film')
  expect(html).not.toContain('Last season film')

  await page.reload()
  const picker = page.getByRole('combobox', { name: 'Watchlist year' })
  await expect(picker).toHaveValue(String(year))
  await expect(page.locator('.film-title')).toHaveText(['This season film'])
  await picker.selectOption(String(year - 1))
  await expect(page).toHaveURL(new RegExp(`\\?year=${year - 1}$`))
  await expect(page.locator('.film-title')).toHaveText(['Last season film'])
  await page.reload()
  await expect(picker).toHaveValue(String(year - 1))
  await expect(page.locator('.film-title')).toHaveText(['Last season film'])
  await page.goBack()
  await expect(picker).toHaveValue(String(year))
  await expect(page.locator('.film-title')).toHaveText(['This season film'])

  await picker.selectOption(String(year - 2))
  await expect(page.getByText('Our first fright is waiting.')).toBeVisible()
  await expect(page.locator('.progress-copy')).toContainText(
    '0 of 0 films watched'
  )
})

test('a film one viewer adds appears for the other, and their changes come back', async ({
  page,
  browser,
  baseURL
}, info) => {
  const year = season(info, 4)
  const other = await browser.newContext({
    baseURL,
    viewport: info.project.use.viewport,
    storageState: 'state/e2e/auth-b.json'
  })
  try {
    const second = await other.newPage()
    // Controls the 15-second refresh timer instead of waiting for it.
    await second.clock.install()
    await second.goto(`/?year=${year}`)
    await expect(second.getByText('Our first fright is waiting.')).toBeVisible()

    await page.goto(`/?year=${year}`)
    await addFilm(page, 'The Babadook')

    const refreshed = second.waitForResponse((response) =>
      response.url().includes('/api/trpc/films.list')
    )
    await second.clock.runFor(15_000)
    await refreshed
    await expect(second.locator('.film-title')).toHaveText(['The Babadook'])

    const ticked = saved(second, 'setWatched')
    await second
      .getByRole('checkbox', {
        name: 'Mark The Babadook as watched',
        exact: true
      })
      .click()
    expect((await ticked).ok()).toBe(true)
    await page.reload()
    await expect(
      page.getByRole('checkbox', {
        name: 'Mark The Babadook as unwatched',
        exact: true
      })
    ).toBeChecked()
    await expect(page.locator('.save-status')).toHaveText(
      'Saved for both of us'
    )
  } finally {
    await other.close()
  }
})

// A request the server never saw, and a response lost after the server saved
// the film. The retry reuses the film's identifier, so the second case only
// passes if repeated adds are idempotent.
for (const [block, failure] of [
  [5, 'the request never reaches the server'],
  [6, 'the response is lost after the server saves it']
] as const) {
  test(`a failed add can be retried and saves the film exactly once when ${failure}`, async ({
    page
  }, info) => {
    const year = season(info, block)
    await page.goto(`/?year=${year}`)
    await page.getByRole('button', { name: 'Add film', exact: true }).click()
    await page.getByRole('textbox', { name: 'Film title' }).fill('It Follows')
    let committed = false
    await page.route(
      '**/api/trpc/films.add*',
      async (route) => {
        if (block === 6) {
          committed = (await route.fetch()).ok()
        }
        await route.abort()
      },
      { times: 1 }
    )
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Add film', exact: true })
      .click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      'temporarily unavailable'
    )
    expect(committed).toBe(block === 6)
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.save-status')).toHaveText('Changes not saved')
    const retried = saved(page, 'add')
    await page
      .locator('.save-error')
      .getByRole('button', { name: 'Retry', exact: true })
      .click()
    expect((await retried).ok()).toBe(true)
    await expect(page.locator('.save-error')).toHaveCount(0)
    await page.reload()
    await expect(page.locator('.film-title')).toHaveText(['It Follows'])
  })
}
