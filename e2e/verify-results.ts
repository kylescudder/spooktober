// Fails a browser run that passed only because tests went missing, were
// skipped or needed a retry. e2e/run.ts calls this after each Playwright
// config. Raise a config's minimum in run.ts when adding journeys. Returns the
// number of passing tests, or null when the run is incomplete.
import { readFile } from 'node:fs/promises'

interface Stats {
  expected: number
  unexpected: number
  skipped: number
  flaky: number
}

export async function verifyResults(
  label: string,
  file: string,
  minimum: number
): Promise<number | null> {
  let stats: Stats
  try {
    ;({ stats } = JSON.parse(await readFile(file, 'utf8')) as {
      stats: Stats
    })
  } catch {
    console.error(`${label}: no results at ${file}; the run did not finish.`)
    return null
  }
  const problems = [
    stats.unexpected && `${stats.unexpected} failed`,
    stats.skipped && `${stats.skipped} skipped`,
    stats.flaky && `${stats.flaky} flaky`,
    stats.expected < minimum &&
      `only ${stats.expected} passed, expected at least ${minimum}`
  ].filter(Boolean)
  console.log(
    `${label}: ${stats.expected} passed, ${stats.unexpected} failed, ${stats.skipped} skipped, ${stats.flaky} flaky`
  )
  if (problems.length) {
    console.error(`${label} is incomplete: ${problems.join(', ')}`)
    return null
  }
  return stats.expected
}
