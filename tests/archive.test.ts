import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { MIN } from '../src/astro/math'
import { directory } from '../src/geo/places'
import {
  Archive,
  asCallsign,
  fromRemote,
  optionsForFlight,
  remoteObservations,
  type AircraftData,
} from '../src/travel/archive'
import {
  bridgeHeights,
  cleanTrack,
  flightFromHistory,
  typicalMinute,
  type History,
} from '../src/travel/forecast'
import { localClock, localDate } from '../src/geo/time'
import { endOf, startOf } from '../src/travel/path'

const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf-8')))
const load = (id: string) => gunzipSync(readFileSync('public/data/flights/' + id + '.bin'))
const db = new Archive(load('index'), async (id) => load(id))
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

test('A long near-airport gap uses observed climb profiles and preserves measured endpoints', () => {
  const a = { ...from, lat: 25, lon: 50, ground: 0 }
  const b = { ...to, lat: 25, lon: 54, ground: 0 }
  function make(day: number, gap: boolean, peak = 10000) {
    const readings = [10, 3400, 6600, peak, peak, 6400, 3000, 10]
    return cleanTrack({
      from: a,
      to: b,
      provider: 'adsb.lol',
      call: 'XXX123',
      samples: readings.flatMap((altitude, i) =>
        gap && i > 0 && i < 6
          ? []
          : [
              {
                lat: 25,
                lon: 50 + (4 * i) / 7,
                t: Date.UTC(2026, 1, day, 8, 7 * i),
                altitude,
                gap: gap && i === 6,
              },
            ],
      ),
    })!
  }
  const g = make(3, true)
  const [lo, hi] = g.bridges![0]
  const profile = bridgeHeights(g, [make(1, false), make(2, false, 10400), make(1, true)])
  assert.equal(profile.borrowed, 42 * MIN)
  assert.equal(profile.modelled, 0)
  assert.deepEqual(profile.donors, ['2026-02-01', '2026-02-02'])
  assert.equal(profile.points[lo], g.points[lo])
  assert.equal(profile.points[hi], g.points[hi])
  const middle = profile.points[Math.round((lo + hi) / 2)]
  assert.ok(middle.gap && middle.altitude >= 10000)
  assert.ok(g.points[Math.round((lo + hi) / 2)].altitude < 3000)
  const model = bridgeHeights(g, [make(1, true)])
  assert.equal(model.modelled, 42 * MIN)
  assert.equal(model.borrowed, 0)
  assert.ok(Math.max(...model.points.map((p) => p.altitude)) > 7000)
  const future = make(4, false)
  const observed = flightFromHistory([g, future], a, b, g.date, g.call)
  assert.equal(observed.evidence?.borrowedMinutes, 0)
  assert.equal(observed.evidence?.modelledMinutes, 42)
})

test('Join compatible overnight fragments only with a matching aircraft and plausible motion', () => {
  const x = Date.parse('2026-07-14T20:30Z') / 1000
  const head: AircraftData = {
    callsign: 'DLH401',
    icao24: '0abc01',
    start_airport_ident: 'KJFK',
    end_airport_ident: null,
    timestamps: [[x, x + 2700, x + 5400]],
    path: {
      coordinates: [
        [
          [-73.77, 40.643, 90],
          [-67, 43, 33000],
          [-60, 46, 36000],
        ],
      ],
    },
  }
  const tail: AircraftData = {
    callsign: 'DLH401',
    icao24: '0abc01',
    start_airport_ident: null,
    end_airport_ident: 'EDDF',
    timestamps: [[x + 18000, x + 22400, x + 25200]],
    path: {
      coordinates: [
        [
          [-15, 53, 37000],
          [0, 52, 34000],
          [8.56, 50.04, 400],
        ],
      ],
    },
  }
  const [whole] = remoteObservations([tail, head], dir)
  assert.ok(whole.samples[3].gap)
  assert.ok(!JSON.stringify(whole).includes('0abc01'))
  const history = cleanTrack(whole)!
  assert.equal(history.gapMS / MIN, 210)
  assert.equal(history.span / MIN, 420)
  assert.equal(history.date, '2026-07-14')
  assert.equal(history.from.code, 'JFK')
  assert.equal(history.to.code, 'FRA')
  for (const incompatible of [
    { ...tail, icao24: undefined },
    { ...tail, icao24: 'abc002' },
    { ...tail, callsign: 'DLH400' },
    { ...tail, timestamps: [[x + 5700, x + 20000, x + 25000]] },
    { ...tail, timestamps: [[x + 86400, x + 90000, x + 93000]] },
    {
      ...tail,
      path: {
        coordinates: [
          [
            [-15, 53, 350],
            [0, 52, 32000],
            [8.56, 50.04, 420],
          ],
        ],
      },
    },
  ])
    assert.deepEqual(remoteObservations([head, incompatible], dir), [])
})

test('The July pack recovers overnight JFK to Frankfurt, marks missing ocean coverage and predicts only from earlier flights', async () => {
  const combined = new Archive(load('index'), async (id) => load(id), load('07/index'))
  const query = { number: 'LH401', date: '2026-07-14' }
  const sets = await combined.search(query, dir)
  assert.equal(sets.length, 6)
  const [record] = optionsForFlight(query, sets)
  assert.equal(record.source, 'recorded')
  assert.equal(startOf(record), Date.parse('2026-07-14T20:05:54Z'))
  assert.equal(endOf(record), Date.parse('2026-07-15T03:15:17Z'))
  assert.equal(record.from.code, 'JFK')
  assert.equal(record.to.code, 'FRA')
  assert.ok(record.evidence!.gapMinutes > 60)
  assert.ok(record.points.some((p) => p.gap))
  const [forecast] = optionsForFlight({ ...query, date: '2027-07-14' }, sets)
  assert.ok(forecast.evidence!.n >= 3)
  assert.equal(forecast.evidence!.proxy, undefined)
  assert.equal(forecast.evidence!.callsign, 'DLH401')
  const [actualEarlier] = optionsForFlight(
    query,
    sets.filter((x) => x.samples[0].t !== startOf(record)),
  )
  assert.deepEqual(actualEarlier.evidence!.observations, ['2026-07-13'])
})

test('The summer and winter index partitions resolve their own rows without seasonal clock mixing', async () => {
  const combined = new Archive(load('index'), async (id) => load(id), load('07/index'))
  const query = { number: 'LH400', date: '2027-07-14' }
  const sets = await combined.search(query, dir)
  assert.ok(sets.length > 10)
  const [summer] = optionsForFlight(query, sets)
  const [winter] = optionsForFlight({ ...query, date: '2027-01-21' }, sets)
  assert.equal(summer.evidence!.date.slice(0, 7), '2026-07')
  assert.equal(winter.evidence!.date.slice(0, 7), '2026-12')
  assert.ok(summer.evidence!.observations.every((s) => s.startsWith('2026-07')))
  assert.ok(winter.evidence!.observations.every((s) => s.startsWith('2026-12')))
})
