// Self-contained e2e run: `bun run test:e2e [playwright args]`.
//
// 1. Starts a throwaway Postgres cluster (initdb in a temp dir, free port),
//    unless E2E_DATABASE_URL already names a disposable local database.
// 2. Migrates it and seeds throwaway, verified password users. The random
//    credentials exist only in this process and the Playwright children.
// 3. Builds the app, then runs both Playwright configs on free ports, even
//    when the first fails:
//    - playwright.config.ts: the production server without sign-in settings,
//      plus the watchlist fixture host (see e2e/fixtures/watchlist).
//    - playwright.auth.config.ts: the production server with Better Auth;
//      e2e/setup.ts signs in through the real sign-in page.
//    Each run's results.json must show no failed, skipped or flaky tests and
//    at least the expected number of passes (e2e/verify-results.ts).
// 4. Stops the cluster and deletes its directory, even on failure.
//
// No production data, accounts or secrets are used.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashPassword } from 'better-auth/crypto'
import postgres from 'postgres'
import { verifyResults } from './verify-results'

// Per-repository settings.
const DATABASE_NAME = 'spooktober_e2e_test'
const MIGRATE = ['bun', 'src/server/cli.ts', 'migrate']
const BUILD = ['bun', 'run', 'build']
// Passing tests each config must report on a full run. Raise these when adding
// journeys; a lower count means tests stopped being discovered.
const SUITES = [
  {
    label: 'Public pages and watchlist fixture',
    config: 'playwright.config.ts',
    results: 'artifacts/tanstack-migration/results.json',
    minimum: 30
  },
  {
    label: 'Signed-in app',
    config: 'playwright.auth.config.ts',
    results: 'state/e2e/results.json',
    minimum: 30
  }
]

const run = (command: string[], env: NodeJS.ProcessEnv = process.env) => {
  const result = spawnSync(command[0], command.slice(1), {
    stdio: 'inherit',
    env
  })
  if (result.status !== 0)
    throw new Error(`${command.join(' ')} exited with ${result.status}`)
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

const cleanup: (() => Promise<void> | void)[] = []
async function teardown() {
  for (const step of cleanup.reverse()) {
    try {
      await step()
    } catch (error) {
      console.error('e2e cleanup:', error)
    }
  }
  cleanup.length = 0
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => void teardown().then(() => process.exit(130)))

async function throwawayDatabase() {
  const external = process.env.E2E_DATABASE_URL
  if (external) {
    const url = new URL(external)
    if (!['localhost', '127.0.0.1'].includes(url.hostname))
      throw new Error('E2E_DATABASE_URL must be a local disposable database.')
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.pathname.slice(1).startsWith(DATABASE_NAME) ||
      !url.pathname.endsWith('_test')
    )
      throw new Error(
        'Use a local PostgreSQL database starting with spooktober_e2e_test and ending in _test.'
      )
    return external
  }
  if (spawnSync('initdb', ['--version']).status !== 0)
    throw new Error(
      'initdb not found. Install Postgres (brew install postgresql@18) or set E2E_DATABASE_URL to a disposable local database.'
    )
  const dir = await mkdtemp(join(tmpdir(), `${DATABASE_NAME}-`))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  const data = join(dir, 'data')
  const port = await freePort()
  // macOS Postgres refuses to start without a valid locale in the
  // environment; TCP only, because temp-dir socket paths can exceed the limit.
  const pgEnv = { ...process.env, LC_ALL: 'C', LANG: 'C' }
  run(
    [
      'initdb',
      '-D',
      data,
      '-U',
      'postgres',
      '--auth=trust',
      '-E',
      'UTF8',
      '--locale=C',
      '--no-instructions'
    ],
    pgEnv
  )
  run(
    [
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(dir, 'postgres.log'),
      '-o',
      `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`,
      '-w',
      'start'
    ],
    pgEnv
  )
  cleanup.push(() =>
    run(['pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop'], pgEnv)
  )
  const admin = postgres(`postgres://postgres@127.0.0.1:${port}/postgres`, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  await admin.unsafe(`CREATE DATABASE ${DATABASE_NAME}`)
  await admin.end()
  return `postgres://postgres@127.0.0.1:${port}/${DATABASE_NAME}`
}

// Tests own fixed years and expect them to start empty. A reused disposable
// database (E2E_DATABASE_URL) still holds the previous run's films.
async function clearFilms(databaseUrl: string) {
  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  try {
    await sql`TRUNCATE films`
  } finally {
    await sql.end()
  }
}

// Throwaway verified password accounts. The tester, second viewer and
// revocable member are allowlisted; the outsider is verified but not, as after
// access is removed.
async function seedUsers(databaseUrl: string) {
  const users = [
    ['E2E Tester', `e2e-${randomUUID()}@example.test`],
    ['Second Viewer', `second-viewer-${randomUUID()}@example.test`],
    ['Revocable Member', `revocable-${randomUUID()}@example.test`],
    ['Former Member', `former-member-${randomUUID()}@example.test`]
  ].map(([name, email]) => ({
    name,
    email,
    password: randomBytes(24).toString('base64url')
  }))
  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  try {
    // Reused disposable databases must start a new run's auth budget.
    // Rate limits remain enabled and accumulate normally within the run.
    await sql`TRUNCATE auth_rate_limit`
    for (const { name, email, password } of users) {
      const userId = randomUUID()
      await sql`INSERT INTO auth_user (id, name, email, email_verified)
        VALUES (${userId}, ${name}, ${email}, true)`
      await sql`INSERT INTO auth_account (id, account_id, provider_id, user_id, password)
        VALUES (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hashPassword(password)})`
    }
  } finally {
    await sql.end()
  }
  const [user, second, revocable, outsider] = users
  return {
    user: user!,
    second: second!,
    revocable: revocable!,
    outsider: outsider!
  }
}

// Runs one Playwright config and checks its results. Resolves to the number
// of passing tests, or null if anything failed, was skipped or went missing.
async function playwright(
  suite: (typeof SUITES)[number],
  env: NodeJS.ProcessEnv
) {
  const args = process.argv.slice(2)
  // A filtered run (extra arguments such as --grep or a file) may match only
  // one config; the combined run must still pass at least one test.
  const filtered = args.length > 0
  await rm(suite.results, { force: true })
  const child = spawn(
    'bunx',
    [
      '--no-install',
      'playwright',
      'test',
      '--config',
      suite.config,
      ...(filtered ? ['--pass-with-no-tests'] : []),
      ...args
    ],
    { stdio: 'inherit', env }
  )
  const code = await new Promise<number>((resolve) => {
    child.on('error', (error) => {
      console.error(`${suite.label}: could not start Playwright:`, error)
      resolve(1)
    })
    child.on('exit', (status) => resolve(status ?? 1))
  })
  const passed = await verifyResults(
    suite.label,
    suite.results,
    filtered ? 0 : suite.minimum
  )
  return code === 0 ? passed : null
}

let exitCode = 1
try {
  const databaseUrl = await throwawayDatabase()
  run(MIGRATE, { ...process.env, DATABASE_URL: databaseUrl })
  await clearFilms(databaseUrl)
  const { user, second, revocable, outsider } = await seedUsers(databaseUrl)
  if (process.env.E2E_SKIP_BUILD !== '1') run(BUILD)

  const publicPort = await freePort()
  let fixturePort = await freePort()
  while (fixturePort === publicPort) fixturePort = await freePort()
  const publicPassed = await playwright(SUITES[0]!, {
    ...process.env,
    E2E_PORT: String(publicPort),
    E2E_FIXTURE_PORT: String(fixturePort),
    E2E_DATABASE_URL: databaseUrl,
    E2E_WATCHLIST_DATABASE_URL: databaseUrl
  })
  // Chosen only now: the public suite takes minutes, and its servers have
  // stopped, so this port is still free when the signed-in server starts.
  const authPort = await freePort()
  const origin = `http://localhost:${authPort}`
  const authPassed = await playwright(SUITES[1]!, {
    ...process.env,
    E2E_PORT: String(authPort),
    E2E_BASE_URL: origin,
    E2E_DATABASE_URL: databaseUrl,
    E2E_USERNAME: user.email,
    E2E_PASSWORD: user.password,
    E2E_SECOND_USERNAME: second.email,
    E2E_SECOND_PASSWORD: second.password,
    E2E_REVOCABLE_USERNAME: revocable.email,
    E2E_REVOCABLE_PASSWORD: revocable.password,
    E2E_OUTSIDER_USERNAME: outsider.email,
    E2E_OUTSIDER_PASSWORD: outsider.password,
    // Production server settings for the throwaway environment. Email is
    // never sent: the seeded users sign in with passwords.
    NODE_ENV: 'test',
    PORT: String(authPort),
    DATABASE_URL: databaseUrl,
    APP_ORIGIN: origin,
    PUBLIC_URL: origin,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    BREVO_API_KEY: 'e2e-unused',
    AUTH_EMAIL_FROM: 'e2e@example.test',
    AUTH_ALLOWED_EMAILS: [user, second, revocable]
      .map(({ email }) => email)
      .join(',')
  })
  exitCode =
    publicPassed !== null &&
    authPassed !== null &&
    publicPassed + authPassed > 0
      ? 0
      : 1
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
} finally {
  await teardown()
}
process.exit(exitCode)
