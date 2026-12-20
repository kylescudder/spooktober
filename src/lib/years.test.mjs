import test from 'node:test'
import assert from 'node:assert/strict'
import { currentYear, pickerYears, watchlistSearch } from './years.ts'

test('year URLs accept whole calendar years and leave invalid or missing values at the current-year default', () => {
  assert.deepEqual(watchlistSearch({ year: '2025' }), { year: 2025 })
  assert.deepEqual(watchlistSearch({ year: 2031 }), { year: 2031 })
  for (const year of [
    undefined,
    null,
    '',
    'invalid',
    '2026.5',
    2026.5,
    1899,
    10000,
    [2026],
    true
  ]) {
    assert.deepEqual(watchlistSearch({ year }), { year: undefined })
  }
})

test('the year picker offers 2020 to next year, newest first, plus any year opened directly', () => {
  const next = currentYear() + 1
  const years = pickerYears(currentYear())
  assert.equal(years[0], next)
  assert.equal(years.at(-1), 2020)
  assert.equal(years.length, next - 2020 + 1)
  assert.deepEqual(
    years,
    [...years].sort((a, b) => b - a)
  )
  assert.equal(pickerYears(2401)[0], 2401)
  assert.equal(pickerYears(2401).at(-1), 2020)
  assert.equal(pickerYears(1999).at(-1), 1999)
  assert.equal(pickerYears(1999)[0], next)
})
