import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOUR } from '../src/astro/math'
import { convention } from '../src/astro/rules'
import { berlin } from '../src/geo/places'
import { calendar, eventCSV, pointCSV, routeCSV } from '../src/storage/exports'
import { parseJourney } from '../src/storage/local'
import { crossingTimes } from '../src/travel/events'
import { parseTrack } from '../src/travel/import'
import { journeyGPX } from '../src/travel/gpx'
import type { Journey } from '../src/travel/types'
import { timeline } from '../src/travel/presentation'
import { callsignFilter } from '../src/travel/archive'

function sample(): Journey {
  const time = Date.parse('2026-03-20T05:30:00Z')
  const points = [0, 5, 11, 16].map((h) => ({
    ...berlin,
    t: time + h * HOUR,
    altitude: 36,
    horizon: 34,
  }))
  const rules = convention()
  const trip: Journey = {
    version: 1,
    id: 't',
    savedAt: time,
    name: 'Frühling 💫 in Berlin',
    rules,
    legs: [{ mode: 'track', source: 'import', from: berlin, to: berlin, points }],
    events: [],
  }
  trip.events = crossingTimes(trip.legs, rules)
  return trip
}

test('the travel sheet samples local schedules, endpoints and crossings in time order', async () => {
  const j = sample()
  const text = await pointCSV(j, 30)
  const rows = text.trim().split('\r\n')
  assert.match(rows[0], /fajr_local.*fajr_utc.*isha_basis/)
  assert.match(rows[1], /05:30:00.000Z/)
  assert.match(rows.at(-1)!, /21:30:00.000Z/)
  assert.ok(rows.length > 34)
  assert.ok(rows.slice(1).every((row) => row.includes('Europe/Berlin')))
  assert.ok(rows.slice(1).every((s, i) => !i || s > rows[i]))
  await assert.rejects(pointCSV(j, 0))
})

test('the timed route round-trips and the crossing CSV contains full solar details', () => {
  const j = sample()
  const rows = parseTrack(routeCSV(j))
  assert.equal(rows[2].t, j.legs[0].points[2].t)
  assert.equal(rows[3].altitude, 36)
  const csv = eventCSV(j)
  assert.ok(csv.includes('Solar noon'))
  assert.ok(csv.includes('Isha'))
  assert.equal(csv.trim().split('\r\n').length, j.events.length + 1)
  assert.equal(timeline(j.legs, j.events, true).length, j.events.length + 2)
})

test('GPX exports unique times and escapes location and trip names', () => {
  const j = sample()
  j.name = 'مسار & <test>\u0000'
  j.legs[0].from = { ...j.legs[0].from, name: 'A & B' }
  j.legs[0].points[0].lon = 180
  j.legs[0].points[0].altitude = 10000
  j.legs[0].points[1].gap = true
  const gpx = journeyGPX(j)
  assert.ok(gpx.includes('مسار &amp; &lt;test&gt;</name>'))
  assert.ok(gpx.includes('Depart A &amp; B'))
  assert.ok(gpx.includes('lon="-180"><ele>10000</ele>'))
  assert.ok(gpx.includes('<safar:gap>1</safar:gap>'))
  assert.equal((gpx.match(/<wpt /g) || []).length, timeline(j.legs, j.events).length)
  assert.equal((gpx.match(/<trkpt /g) || []).length, j.legs[0].points.length)
  assert.ok(gpx.includes('<name>Dhuhr · '))
})

test('calendar is UTC with safe UTF-8 lines and omits reverse crossings', () => {
  const j = sample()
  j.name = 'مسار الرحلة'.repeat(10) + '\r\nSUMMARY:ignored'
  const first = calendar(j)
  assert.ok(first.includes('DTSTART:20260320T'))
  assert.ok(!first.includes('\r\nSUMMARY:ignored'))
  assert.ok(first.split('\r\n').every((s) => Buffer.byteLength(s) <= 75))
  j.events.push({ ...j.events[0], key: 'fajr', direction: 'reverse' })
  assert.equal(calendar(j, j.savedAt), calendar({ ...j, events: j.events.slice(0, -1) }, j.savedAt))
})

test('backup import reuses rules and geometry while ignoring IDs and supplied predictions', () => {
  const j = sample()
  const parsed = parseJourney(JSON.stringify(j))
  assert.equal(parsed.rules.method, 'acaroglu')
  assert.equal(parsed.legs[0].points.length, 4)
  assert.ok(!('events' in parsed) && !('id' in parsed))
  assert.throws(() =>
    parseJourney(JSON.stringify({ ...j, rules: { ...j.rules, method: 'constructor' } })),
  )
  assert.throws(() =>
    parseJourney(JSON.stringify({ ...j, rules: { ...j.rules, polar: 'made-up' } })),
  )
  assert.throws(() =>
    parseJourney(
      JSON.stringify({ ...j, legs: [{ ...j.legs[0], evidence: { archive: 'other' } }] }),
    ),
  )
  assert.throws(() =>
    parseJourney(JSON.stringify({ ...j, legs: [{ ...j.legs[0], points: [{}, {}] }] })),
  )
})

test('small flight numbers exclude longer callsigns before paging through online history', () => {
  const match = callsignFilter('UAE2')
  assert.ok('and' in match)
  const predicate = match.and[1]
  assert.ok('not' in predicate)
  assert.equal(predicate.not?.or.length, 36)
  assert.ok(predicate.not?.or.some((e) => e.callsign_prefix === 'UAE20'))
  assert.ok(predicate.not?.or.some((e) => e.callsign_prefix === 'UAE2X'))
})
