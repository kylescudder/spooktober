# Spooktober

Kyle and Rhiann's shared Halloween film watchlist. **TanStack Start + TanStack Router + React + TypeScript, tRPC, Zod and PostgreSQL.** One application lives in `src/`; one Node.js process renders the page and handles film changes.

- Cosy pumpkin-and-candle styling, with phone and keyboard controls.
- The current film list is rendered on the server; React handles dragging, checkboxes, adding films, title edits and confirmed removal.
- Each film's actions menu offers **Edit title** and **Remove film**. Edits keep its place and watched date; removal updates progress and numbering for the selected year. Failed saves retain a retry, including removals whose response was lost.
- The year picker defaults to the current calendar year. Each year's films, order and progress are separate; `?year=2026` links to a specific season and survives reloads. The picker includes 2020 through next year (and any year opened directly).
- Self-hosted Better Auth provides sign-in; only Kyle and Rhiann's verified, allowlisted emails can read or change films.
- tRPC shares API input/output types with the client; Zod validates requests, responses and JSON imports.
- PostgreSQL saves synchronize through a refresh every 15 seconds and when a page regains focus.
- Concurrent writes coordinate across app instances. Add retries do not duplicate films; stale reorders retain additions.
- Twenty supplied films can be explicitly seeded, with Scream 7, Iron Lung and Primate already watched.

```text
src/
  routes/                    # TanStack Router pages, tRPC endpoint and health route
  router.tsx, start.ts        # Router and request middleware configuration
  film-list.tsx              # Interactive React watchlist
  server/                    # Drizzle schema, tRPC router, maintenance commands and tests
  lib/, components/          # Shared Zod schemas, typed client and UI components
  styles.css, vendor/        # Styling
  seed.json                  # Original film list
drizzle/                     # Drizzle migrations (bun run db:generate after schema changes)
public/                      # Artwork and favicon for this app
Dockerfile, compose.yaml     # Production app using the shared platform
compose.dev.yaml             # Local app and development PostgreSQL
.output/                     # Generated Nitro production server and assets, ignored by Git
```

## Sign-in with Better Auth

Sign-in is self-hosted [Better Auth](https://www.better-auth.com): email code, magic link, password and passkey, for the addresses in `AUTH_ALLOWED_EMAILS` only. Sessions and sign-in data live in the app's PostgreSQL database; emails are sent through Brevo. There is no sign-up.

Sign-in lives at `/auth/sign-in`, and signed-in viewers get an account menu with Profile and Sign out. An authenticated user whose email is unverified or no longer invited sees an access-denied page and cannot use the API. The server-rendered page and every tRPC procedure check access independently.

Missing or invalid Better Auth settings show a setup message and deny film API access. Builds require neither auth settings nor database access; the Docker image receives configuration at startup, and no setting is sent to the browser. Settings the app no longer uses are ignored.

See [runtime configuration](deploy/README.md#runtime-configuration) and [Sign-in with Better Auth](deploy/README.md#sign-in-with-better-auth) before production release.

## Run locally with Docker

On a fresh checkout, copy `.env.example` to `.env` and configure Better Auth as described above. Preserve an existing private `.env`. The local Compose file supplies a development-only PostgreSQL connection and clears `PUBLIC_URL` for localhost.

```sh
docker compose -f compose.dev.yaml up -d postgres
docker compose -f compose.dev.yaml build
docker compose -f compose.dev.yaml run --rm spooktober node database.cjs migrate
docker compose -f compose.dev.yaml run --rm spooktober node database.cjs seed
docker compose -f compose.dev.yaml up -d spooktober
```

Open <http://localhost:8080>. Seed once for a fresh list, or use `node database.cjs import -` with an exported JSON list instead. Seed/import refuse to replace a populated year. Normal startup applies neither migrations nor seed data. `docker compose -f compose.dev.yaml down` retains the development database volume.

The original shared list belongs to **2026**, preserving its order, watched status and timestamps. Run `db migrate` as the schema owner before starting a new version; the schema lives in `src/server/schema.ts` and migrations in `drizzle/`, applied by Drizzle, whose journal sits in a `drizzle` schema the runtime role can't see. Other seasons start empty. `export` without `--year` backs up **all seasons**, including a `year` on every film; `import` restores those year associations and each season's order in one transaction. Supply `--year 2026` to export a single season, for example `bun run db export /tmp/spooktober-2026.json --year 2026`. Single-season exports omit the year, so supply the same `--year` when restoring. Seed and untagged imports default to the current year. Tagged imports with an explicit `--year` reject any other season. All target years must be empty, and film IDs remain globally unique; imports refuse reused IDs. Explicit seeding in another year generates fresh IDs.

## Develop with Bun

Use Bun 1.4.4 for package management, tests and the `bun run db` commands, and Node.js 22.13 or newer for the app runtime. Start only the local PostgreSQL service above, run `bun install --frozen-lockfile`, and set the following development connection in your private `.env`, alongside your Better Auth settings:

```dotenv
DATABASE_URL=postgres://spooktober_owner:local-development-only@127.0.0.1:54329/spooktober?sslmode=disable
PUBLIC_URL=
```

```sh
bun run db:migrate
bun run db seed
bun run dev
```

Skip seed if the database already contains your list. TanStack Start serves the page and tRPC from <http://localhost:8080>; no separate backend process is needed. `bun run build` and `bun run start` run a production build locally. Database credentials remain server-only and are read at runtime, so building requires no PostgreSQL connection.

## Checks

```sh
bun run typecheck
bun run test
bun run build
bunx --no-install playwright install chromium
bun run test:e2e
```

`bun run test:e2e` runs two Playwright configurations against the production build (see [Self-contained browser tests](#self-contained-browser-tests)). The signed-in suite (`e2e/*.auth.ts`) signs in through the real sign-in page and covers adding, ticking, renaming, removing and reordering films (mouse and keyboard), server-rendered year links and separate years, two viewers sharing changes, failed-save retry, sign-out, signed-out and forged sessions, session expiry, access revoked mid-session, and cross-site write protection. A separate test-only Vite host (`e2e/films.spec.ts`, `e2e/years.spec.ts`) mounts the production watchlist route with the signed-in viewer supplied at the existing trusted-session seam and the server loader replaced by an API read; it covers detailed retry, keyboard and year-picker edge cases against the real tRPC transport and PostgreSQL. That fixture is absent from production builds.

Integration tests require a disposable PostgreSQL cluster with a privileged test login. They create uniquely named databases; the control database must end in `_test`. With the local development cluster:

```sh
docker compose -f compose.dev.yaml exec postgres createdb -U spooktober_owner spooktober_test
TEST_DATABASE_URL='postgres://spooktober_owner:local-development-only@127.0.0.1:54329/spooktober_test?sslmode=disable' bun run test:integration
```

Create the control database once. Tests cover migrations, restricted runtime permissions, typed tRPC transport, trusted-session access policy and origin protection, simultaneous changes across pools, and atomic JSON import/export with timestamp precision. The public Playwright suite covers setup pages at desktop/mobile sizes, metadata, unknown routes, readiness, and fail-closed API responses without Better Auth settings. Email codes, magic links, passkeys, rate limits and profile photos are covered by the integration tests against real PostgreSQL.

The image build runs type checks and database-independent tests; run integration checks before releasing. These tests exercise the server access policy with trusted session fixtures; real password sign-in, sign-out and session expiry are covered by `bun run test:e2e`.

## Self-hosting

Production runs on the host (ARM macOS with Colima), using the shared PostgreSQL server, Caddy and Cloudflare Tunnel. The [host operating guide](deploy/README.md) contains runtime configuration, deployment, database maintenance and recovery instructions; shared infrastructure is maintained in `/Users/kyle/platform/runbook.md`.

One TanStack Start container joins the platform's existing web/database networks and publishes no host port. The image uses Nitro’s standalone Node.js output, with a 256 MiB container limit and a four-connection database pool. Pushes to `main` are checked, published to GHCR and deployed to the host by GitHub Actions; see [CI and releases](deploy/README.md#continuous-integration-and-releases).

Run all pending PostgreSQL migrations before starting the application. For the old hosted watchlist, refresh the private JSON export before cutover and import it into an empty season with `--year 2026`.

## Artwork

The [pumpkin-and-candle illustration](public/images/pumpkins-and-candles.png) was created with built-in imagegen. Prompt: two warm orange pumpkins, one small gently smiling jack-o-lantern, two ivory candles with amber flames and autumn leaves; a hand-painted vintage storybook/gouache vignette, rich pumpkin orange, warm cream and brown shadows, transparent background, no text or logos. Generated at 1536 × 1024.

## Runtime configuration

Server settings are validated with `@t3-oss/env-core` and Zod when they are read.
Production builds need no runtime credentials. Invalid settings report their names
without logging secret values; see `.env.example` for the deployment settings.
Migration commands validate database settings independently of sign-in configuration.
Missing or invalid Better Auth settings retain the existing setup response. `PUBLIC_URL`, when supplied, must be an exact HTTP(S) origin.

## Self-contained browser tests

Run `bun install --frozen-lockfile`, install Chromium with
`bunx --no-install playwright install chromium`, then run `bun run test:e2e`.
Homebrew PostgreSQL tools (`brew install postgresql@18`) must be on PATH.
The harness creates a temporary local cluster, migrates it, seeds a verified
throwaway account with a random password, builds the app, and signs in through
the real password form. It stops and removes the cluster on completion.
No production accounts or stored credentials are needed.

Tests live permanently in `e2e/`. Reports are ignored artifacts. Name new
browser tests `*.spec.ts` (public pages and the fixture host) or `*.auth.ts`
(signed in); other names are not discovered. Each run must report no failed,
skipped or flaky tests and at least the expected number of passes
(`e2e/verify-results.ts`; raise the minimums in `e2e/run.ts` when adding
tests). ESLint rejects committed `.only`, `.skip`, `.todo` and `.fixme`.
The harness seeds four throwaway accounts: a tester and a second viewer (both
signed in by `e2e/setup.ts`), a member whose access a test revokes, and a
verified address outside the allowlist. Tests that sign in clear the
disposable database's sign-in rate-limit budget first, because local
requests share one bucket. Session and access-revocation tests run on desktop
only. Extra arguments (for example `--grep` or a file) are passed to both
configurations; a filtered run must pass at least one test, and skips no
minimum. Each run empties the film table first, so a reused database starts
clean.
`E2E_SKIP_BUILD=1` reuses a current build. `E2E_EVIDENCE=1` keeps a screenshot
and video of every signed-in test in `state/e2e/test-results/` for PR evidence;
videos include sign-in steps, so keep them local. `E2E_DATABASE_URL` may name a
disposable local PostgreSQL database whose name starts with
`spooktober_e2e_test` and ends in `_test` (for example
`spooktober_e2e_test_local_test`); migrations and
fixtures modify that database, so never point it at valuable data.
Passkeys, email codes and magic links in the browser, real email delivery,
touch dragging, Safari and production are not exercised.
