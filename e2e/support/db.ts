// Changes test-run state in the throwaway database that e2e/run.ts created.
// It never signs anyone in or grants access: tests still sign in through the
// real page, and the app checks every request against PostgreSQL itself.
import postgres from 'postgres'
import { requireEnv } from './env'

async function withDatabase<T>(work: (sql: postgres.Sql) => Promise<T>) {
  const url = new URL(requireEnv('E2E_DATABASE_URL'))
  const name = url.pathname.slice(1)
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !name.startsWith('spooktober_e2e_test') ||
    !name.endsWith('_test')
  )
    throw new Error('Browser tests change only the local disposable database.')
  const sql = postgres(url.href, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {}
  })
  try {
    return await work(sql)
  } finally {
    await sql.end()
  }
}

// Sign-in attempts from the local browser share one rate-limit bucket (there
// is no Cloudflare client IP), allowing 5 a minute. Tests that sign in clear
// that budget first; auth.integration.ts covers the limits themselves.
export function resetSignInBudget() {
  return withDatabase((sql) => sql`DELETE FROM auth_rate_limit`)
}

// Ends one browser session, as if seven days had passed.
export async function expireSession(token: string) {
  const rows = await withDatabase(
    (sql) =>
      sql`UPDATE auth_session SET expires_at = now() - interval '1 minute'
        WHERE token = ${token} RETURNING id`
  )
  if (rows.length !== 1) throw new Error('The session to expire was not found.')
}

// Marks an account's email as verified or not. Unverified accounts keep their
// session but lose access to the watchlist on their next request.
export async function setEmailVerified(email: string, verified: boolean) {
  const rows = await withDatabase(
    (sql) =>
      sql`UPDATE auth_user SET email_verified = ${verified}
        WHERE email = ${email} RETURNING id`
  )
  if (rows.length !== 1) throw new Error('The account to change was not found.')
}
