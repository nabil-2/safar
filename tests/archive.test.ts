import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { MIN } from '../src/astro/math'
import { directory } from '../src/geo/places'
import { Archive, asCallsign, fromRemote, optionsForFlight } from '../src/travel/archive'
import { cleanTrack, flightFromHistory, typicalMinute, type History } from '../src/travel/forecast'
import { localClock, localDate } from '../src/geo/time'
import { endOf, startOf } from '../src/travel/path'

const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf-8')))
const load = (id: string) => gunzipSync(readFileSync('public/data/flights/' + id + '.bin'))
const db = new Archive(JSON.parse(load('index').toString()), async (id) => load(id))
const from = dir.airport('FRA')!,
  to = dir.airport('JFK')!
const airline = { from, to, provider: 'adsb.lol' as const, call: 'DLH400' }

test('A dated public trace and a later forecast remain distinct', async () => {
  assert.equal(asCallsign('lh 0400'), 'DLH400')
  assert.equal(asCallsign('EK001'), 'UAE1')
  const q = { number: 'LH400', date: '2026-12-21' }
  const sets = await db.search(q, dir)
  assert.equal(sets.length, 7)
  const [trip] = optionsForFlight(q, sets)
  assert.equal(trip.source, 'recorded')
  assert.equal(trip.from.code, 'FRA')
  assert.equal(trip.to.code, 'JFK')
  assert.equal(startOf(trip), Date.parse('2026-12-21T10:38:23Z'))
  assert.ok(trip.points.length > 50)
  assert.ok(trip.points.some((p) => p.gap))
  const later = { ...q, date: '2027-07-14' }
  const [estimate] = optionsForFlight(later, sets)
  assert.equal(estimate.source, 'forecast')
  assert.equal(localDate(startOf(estimate), from.zone), later.date)
  assert.equal(localClock(startOf(estimate), from.zone).slice(0, 2), '11')
  assert.ok(estimate.evidence!.n >= 3)
  assert.ok((endOf(estimate) - startOf(estimate)) / MIN > 440)
  assert.ok(estimate.evidence!.gapMinutes < 350)
})

test('Multi-sector flight number retains both airport pairs', async () => {
  const q = { number: 'SQ25', date: '2027-02-02' }
  const legs = optionsForFlight(q, await db.search(q, dir))
  assert.deepEqual(legs.map((l) => l.from.code + '-' + l.to.code).sort(), ['FRA-SIN', 'JFK-FRA'])
  assert.ok(legs.every((l) => l.evidence!.n >= 3))
})

test('Reject route changes, duration outliers and geographically aberrant tracks', async () => {
  const [set] = await db.search({ number: 'EK1', date: '2026-12-17' }, dir)
  const h = cleanTrack(set)!
  const times = [h, { ...h, span: h.span + MIN }, { ...h, span: h.span - MIN }]
  const diversion = { ...h, to: from }
  const different = { ...h, points: h.points.map((p) => ({ ...p, lat: p.lat + 15 })) }
  const slowdown = { ...h, span: h.span * 2 }
  const trip = flightFromHistory(
    [...times, diversion, different, slowdown],
    h.from,
    h.to,
    '2027-04-04',
    'EK1',
  )
  assert.equal(trip.evidence!.rejected, 3)
  assert.equal(trip.evidence!.n, 3)
  assert.ok(Math.abs(endOf(trip) - startOf(trip) - h.span) < MIN)
})

test('Spike in position and missing altitude are bridged with marked segments', async () => {
  const [set] = await db.search({ number: 'EK1', date: '2026-12-17' }, dir)
  set.samples[4].lat = -85
  set.samples[6].altitude = 60000
  set.samples[9].altitude = null
  const data = cleanTrack(set)!
  assert.ok(data.dropped >= 3)
  assert.ok(!data.points.some((p) => p.lat < 0 || p.altitude > 17000))
  assert.ok(data.points[6].gap)
})

test('Remote trajectory uses corrected altitude and explicit coverage segments', () => {
  const a = fromRemote(
    {
      callsign: 'DLH400',
      start_airport_ident: 'EDDF',
      end_airport_ident: 'KJFK',
      path: {
        coordinates: [
          [
            [8.55, 50.03, 500],
            [6, 51, 20000],
          ],
          [[-73.7, 40.65, 50]],
        ],
      },
      timestamps: [[10, 20], [30]],
      alt_correction_ft: [[[10, -100]], []],
      path_agl_ft: [[[10, 50]], []],
    },
    dir,
  )!
  assert.equal(a.samples[0].altitude, 400 * 0.3048)
  assert.equal(a.samples[1].altitude, 19900 * 0.3048)
  assert.equal(a.samples[2].altitude, 50 * 0.3048)
  assert.equal(a.samples[2].gap, true)
  assert.equal(a.samples[0].ground!, 400 * 0.3048 - 50 * 0.3048)
})

test('Local departure median wraps across midnight', () => {
  const records = [-1, 1, 2, -2].map((m) => ({
    ...airline,
    start: Date.parse('2026-12-17T23:00Z') + m * MIN,
  })) as History[]
  assert.equal(typicalMinute(records), 0)
})
