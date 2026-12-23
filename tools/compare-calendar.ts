/** Validate locally against a reader's own copy, without redistributing the
 * thesis or its annual table. Requires Poppler's pdftotext on PATH. */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { DAY } from '../src/astro/math'
import { calendarKeys, convention } from '../src/astro/rules'
import { displayTime, schedule } from '../src/astro/schedule'
import { clock } from '../src/geo/time'

if (!process.argv[2])
  throw new Error('Provide the path to a copy of the full 400-page dissertation.')
const rows = execFileSync(
  'pdftotext',
  ['-layout', '-f', '312', '-l', '330', resolve(process.argv[2]), '-'],
  { encoding: 'utf8' },
).split('\n')
const rules = convention()
const site = { lat: 52.52, lon: 13.405, altitude: 118, horizon: 0 }
const bounds = {
  south: 52 + 20 / 60 + 17.68 / 3600,
  north: 52 + 40 / 60 + 31.83 / 3600,
  west: 13 + 5 / 60 + 18.04 / 3600,
  east: 13 + 45 / 60 + 40.18 / 3600,
}
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(-2))
const results = calendarKeys.map((key) => ({ key, earlier: 0, exact: 0, later: 0, largest: 0 }))
let days = 0
for (const row of rows) {
  const d = row.match(/(\d\d)\/(\d\d)\/2024/)
  if (!d) continue
  const cells = row.match(/\d\d:\d\d/g)
  assert.equal(cells?.length, results.length, 'Expected 17 times on ' + d[0])
  const t = Date.UTC(2024, 0, 1, 12) + days * DAY
  assert.equal(new Date(t).toISOString().slice(0, 10), '2024-' + d[2] + '-' + d[1])
  days++
  const times = schedule(site, t, rules, bounds)
  for (const [i, result] of results.entries()) {
    const out = displayTime(times, result.key, rules)
    assert.ok(out != null, 'Missing ' + result.key + ' on ' + d[0])
    const offset = ((minutes(clock(out, 'Europe/Berlin')) - minutes(cells![i]) + 2160) % 1440) - 720
    result[offset < 0 ? 'earlier' : offset > 0 ? 'later' : 'exact']++
    result.largest = Math.max(Math.abs(offset), result.largest)
  }
}
assert.equal(days, 366, 'Expected one row for each day in 2024')
console.table(results)
console.log(
  results.reduce((n, r) => n + r.exact, 0),
  'exact matches out of',
  days * results.length,
)
assert.ok(
  results.every((r) => r.largest <= 1),
  'A difference exceeded one minute.',
)
