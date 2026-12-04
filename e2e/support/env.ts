// Values `bun run test:e2e` provides. A missing value fails the test file
// instead of skipping it, so a partial run cannot pass as a full one.
export function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value)
    throw new Error(
      `${name} is not set. Run the browser suite with bun run test:e2e, which provisions it.`
    )
  return value
}
