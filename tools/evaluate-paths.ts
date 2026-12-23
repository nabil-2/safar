/** Offline backtest using hidden flights from the December sample. Compare a
 * forecast, the same forecast with known start and end times, and the last
 * observed trip. These are agreements between calculated crossings, not
 * observed sunlight or a statement about religious validity. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MIN } from '../src/astro/math'
import { mainKeys, convention } from '../src/astro/rules'
import { distance } from '../src/geo/geometry'
import { directory } from '../src/geo/places'
import { loadTerrain } from '../src/geo/terrain'
import { asCallsign, decode, TrackIndex } from '../src/travel/archive'
import { cleanTrack, flightFromHistory, median } from '../src/travel/forecast'
import { bucket } from '../src/travel/services'
import { crossingTimes } from '../src/travel/events'
import { along, endOf, retime, startOf } from '../src/travel/path'
import type { Leg, Crossing } from '../src/travel/types'

const load = <T>(name: string) =>
  JSON.parse(gunzipSync(readFileSync('public/data/flights/' + name + '.bin')).toString()) as T
const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf8')))
const climate = convention()
const original = globalThis.fetch
globalThis.fetch = async (path) => {
  assert.equal(String(path), './data/surface.bin')
  return new Response(readFileSync('public/data/surface.bin'))
}
try {
  await loadTerrain()
} finally {
  globalThis.fetch = original
}

const input = new TrackIndex(gunzipSync(readFileSync('public/data/flights/index.bin')))
const groups = new Map<string, number[]>()
for (let i = 0; i < input.length; i++) {
  const row = input.row(i)
  const call = asCallsign(row[0])
  if (bucket(call) % 64) continue
  const key = [call, row[1], row[2]].join('/')
  const found = groups.get(key) ?? []
  found.push(i)
  groups.set(key, found)
}
const cache = new Map<number, number[][]>()
function trace(i: number) {
  const n = i >> 9
  if (!cache.has(n)) {
    if (cache.size > 4) cache.delete(cache.keys().next().value!)
    cache.set(n, load<number[][]>(String(n)))
  }
  return cleanTrack(decode(input.row(i), cache.get(n)![i % 512], dir)!)
}
function primary(leg: Leg) {
  return crossingTimes([leg], climate).filter(
    (e) => e.direction === 'forward' && mainKeys.some((k) => k === e.key),
  )
}
function summary(xs: number[]) {
  const sorted = [...xs].sort((a, b) => a - b)
  return [median(sorted), sorted[Math.ceil(xs.length * 0.9) - 1]].map(
    (x) => Math.round(x * 10) / 10,
  )
}
function metrics() {
  let matches = 0,
    missed = 0,
    extra = 0
  const differences: number[] = []
  return {
    add(reference: Crossing[], predicted: Crossing[]) {
      if (reference.map((v) => v.key).join() === predicted.map((v) => v.key).join()) matches++
      const pool = [...predicted]
      for (const actual of reference) {
        const same = pool
          .filter((x) => x.key === actual.key)
          .sort((a, b) => Math.abs(a.t - actual.t) - Math.abs(b.t - actual.t))
        if (!same.length) {
          missed++
          continue
        }
        pool.splice(pool.indexOf(same[0]), 1)
        differences.push(Math.abs(same[0].t - actual.t) / MIN)
      }
      extra += pool.length
    },
    values() {
      return {
        sameOrderedList: matches,
        missed,
        extra,
        paired: differences.length,
        errorMin: summary(differences),
      }
    },
  }
}
const forecast = metrics(),
  adjusted = metrics()
const altitude: number[] = [],
  km: number[] = [],
  starts: number[] = [],
  durations: number[] = []
let used = 0,
  events = 0
for (const ids of groups.values()) {
  if (ids.length < 4) continue
  const history = ids
    .map(trace)
    .filter((v) => v != null)
    .sort((a, b) => a.start - b.start)
  if (history.length < 4) continue
  const test = history.pop()!
  const { from, to, date, call } = test
  if (history.at(-1)!.date === date || test.span < 60 * MIN || test.gapMS > test.span * 0.2)
    continue
  const predicted = flightFromHistory(history, from, to, date, call)
  assert.ok(predicted.evidence!.observations.every((v) => v < date))
  const actual = flightFromHistory([...history, test], from, to, date, call)
  const fixed = retime(predicted, startOf(actual), endOf(actual))
  const observed = primary(actual)
  forecast.add(observed, primary(predicted))
  adjusted.add(observed, primary(fixed))
  events += observed.length
  starts.push(Math.abs(startOf(actual) - startOf(predicted)) / MIN)
  durations.push(Math.abs(test.span - (endOf(predicted) - startOf(predicted))) / MIN)
  for (let n = 1; n < 20; n++) {
    const t = test.start + (n / 20) * test.span
    const a = along(actual.points, t)
    if (a.gap) continue
    const p = along(fixed.points, t)
    km.push(distance(a, p))
    altitude.push(Math.abs(a.altitude - p.altitude))
  }
  used++
}
console.log(
  used,
  'held-out flights,',
  km.length,
  'comparison positions,',
  events,
  'primary forward crossings on the observed paths',
)
console.log('Absolute error [median, p90]', {
  startMin: summary(starts),
  durationMin: summary(durations),
  trackKm: summary(km),
  heightM: summary(altitude),
})
console.log('Using predicted times', forecast.values())
console.log('With start and end times supplied', adjusted.values())
