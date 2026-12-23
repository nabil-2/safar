import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { convention } from '../src/astro/rules'
import { HOUR, MIN } from '../src/astro/math'
import { directory } from '../src/geo/places'
import { comparisonCSV } from '../src/storage/exports'
import { parseJourney } from '../src/storage/local'
import { Archive, optionsForFlight } from '../src/travel/archive'
import {
  comparisonDisplay,
  comparisonPaths,
  crossingRanges,
  pathCrossings,
} from '../src/travel/comparison'
import { endOf, retime, startOf } from '../src/travel/path'

const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf-8')))
const load = (id: string) => gunzipSync(readFileSync('public/data/flights/' + id + '.bin'))
const db = new Archive(load('index'), async (id) => load(id), load('07/index'))
const q = { number: 'SQ25', date: '2027-01-21' }
const estimate = optionsForFlight(q, await db.search(q, dir)).find((l) => l.from.code === 'JFK')!
const rules = convention()

test('Same clocks on accepted historical paths show variation in moving prayer and sunrise times', () => {
  const paths = comparisonPaths(estimate)
  assert.equal(paths.length, 5)
  assert.equal(new Set(paths.map((p) => p.date)).size, paths.length)
  for (const { leg, date } of paths) {
    assert.ok(estimate.evidence!.observations.includes(date))
    assert.equal(startOf(leg), startOf(estimate))
    assert.equal(endOf(leg), endOf(estimate))
  }
  const events = paths.map((p) => pathCrossings(p.leg, rules))
  const view = comparisonDisplay(estimate, events, false)
  assert.deepEqual(
    view.rows.map((r) => r.key),
    ['fajr', 'sunrise'],
  )
  assert.equal(view.rows[0].range, '01:18 +1d – 01:20 +1d')
  assert.equal(view.rows[0].value, '01:19 +1d')
  assert.match(view.rows[1].sample, /5 of 5 paths/)
  assert.match(comparisonDisplay(estimate, events, true).rows[0].value, /AM/)
  const lines = comparisonCSV(estimate, [...events.slice(0, 4), []])
    .trim()
    .split('\r\n')
  assert.equal(lines.length, 10)
  assert.match(lines.at(-1)!, /No crossing/)
  assert.match(lines[0], /recorded_date.*altitude_m.*direction/)
  assert.ok(lines.every((row) => row.split(',').length === lines[0].split(',').length))
})

test('Saved alternatives keep their source times, altitude, gaps and alignment after an offline delay', () => {
  const text = JSON.stringify({ version: 1, legs: [estimate], name: 'Via Frankfurt', rules })
  const [restored] = parseJourney(text).legs
  const dep = startOf(restored) + 29 * MIN
  const arrive = endOf(restored) + 55 * MIN
  const delayed = retime(restored, dep, arrive)
  const paths = comparisonPaths(delayed)
  for (const [i, { leg }] of paths.entries()) {
    assert.equal(startOf(leg), dep)
    assert.equal(endOf(leg), arrive)
    if (i > 0) {
      const samples = restored.alternatives![i - 1].points
      assert.deepEqual(
        leg.points.map((p) => [p.altitude, p.horizon, p.gap]),
        samples.map((p) => [p.altitude, p.horizon, p.gap]),
      )
      assert.ok(samples[0].t < startOf(estimate))
    }
  }
  const corrupt = JSON.parse(text)
  corrupt.legs[0].alternatives[0].points.reverse()
  assert.throws(() => parseJourney(JSON.stringify(corrupt)))
  const repeated = JSON.parse(text)
  repeated.legs[0].alternatives[0].date = estimate.evidence!.date
  assert.throws(() => parseJourney(JSON.stringify(repeated)))
})

test('Repeated, missing, reverse and distant crossings do not become false ranges', () => {
  const events = pathCrossings(estimate, rules)
  const e = events[0]
  const reverse = { ...e, direction: 'reverse' as const }
  const [one] = crossingRanges([[e], [reverse], []])
  assert.equal(one.count, 1)
  assert.deepEqual(one.range, [e.display, e.display])
  const [two] = crossingRanges([[e], [e, e]])
  assert.equal(two.issue, 'Repeated crossing')
  assert.equal(two.range, undefined)
  const [apart] = crossingRanges([[e], [{ ...e, t: e.t + 5 * HOUR }]])
  assert.equal(apart.range, undefined)
  assert.equal(comparisonDisplay(estimate, [[e], [reverse]], false, 1).rows[0].value, '—')
  assert.match(comparisonDisplay(estimate, [[e], [reverse]], false).note, /1 path /)
  const change = Date.parse('2027-11-07T04:30:00Z')
  const flight = retime(estimate, change, change + 6 * HOUR)
  assert.match(comparisonDisplay(flight, [], false).header, / · UTC$/)
})
