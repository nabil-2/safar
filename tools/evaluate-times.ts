/** Offline backtest of the actual timing estimator. Each selected service
 * contributes one held-out observation. All clocks refer to local departure
 * dates. Nothing on or after the cutoff reaches the prediction. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MIN } from '../src/astro/math'
import { directory } from '../src/geo/places'
import { shiftDate } from '../src/geo/time'
import { median } from '../src/travel/forecast'
import { decodeTimings, inferTiming, type Timetable } from '../src/travel/services'

const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf8')))
const horizons = [1, 90].map((days) => ({
  days,
  departure: [] as number[],
  duration: [] as number[],
  arrival: [] as number[],
  seasonal: 0,
  absent: 0,
}))
const errors = (x: number[]) => {
  const sorted = x.sort((a, b) => a - b)
  return [median(sorted), sorted[Math.ceil(sorted.length * 0.9) - 1]]
}
const crossSeason = process.argv.includes('--mixed')
let selected = 0
for (let b = crossSeason ? 8 : 0; b < 512; b += 16) {
  const packed = readFileSync('public/data/times/' + b + '.bin')
  for (const [call, from, , deltas] of JSON.parse(gunzipSync(packed).toString()) as Timetable[]) {
    if (deltas.length < 202) continue
    const month = crossSeason ? (Math.floor(b / 16) % 9) + 1 : 9
    const prefix = '2026-' + String(month).padStart(2, '0') + '-'
    const rows = decodeTimings(dir.airport(from)!, deltas).filter((v) => v.date <= prefix + '31')
    if (rows.length < 101) continue
    const actual = rows.at(-1)!
    if (!actual.date.startsWith(prefix) || rows.at(-2)!.date === actual.date) continue
    const sample = horizons.map(({ days }) => {
      const cutoff = shiftDate(actual.date, 1 - days)
      return rows.filter((v) => v.date < cutoff)
    })
    if (sample.some((rows) => rows.length < 30)) continue
    selected++
    for (const [i, t] of horizons.entries()) {
      const [pred] = inferTiming(call, actual.date, sample[i])
      if (!pred) {
        t.absent++
        continue
      }
      assert.ok(pred.lastDate < shiftDate(actual.date, 1 - t.days))
      if (pred.kind === 'seasonal') t.seasonal++
      const departure = (pred.departure - actual.start) / MIN
      const duration = pred.durationMinutes - actual.minutes
      t.departure.push(Math.abs(departure))
      t.duration.push(Math.abs(duration))
      t.arrival.push(Math.abs(departure + duration))
    }
  }
}
console.log(
  selected,
  'flight numbers and airport pairs with a single departure on the last observed day of the selected month',
  crossSeason ? '(January–September 2026)' : '(September 2026)',
)
for (const t of horizons) {
  console.log(
    t.days,
    'days ahead,',
    t.departure.length,
    'estimates,',
    t.absent,
    'unavailable,',
    t.seasonal,
    'seasonal',
  )
  console.log('Absolute error in minutes [median, p90]', {
    departure: errors(t.departure),
    duration: errors(t.duration),
    arrival: errors(t.arrival),
  })
}
