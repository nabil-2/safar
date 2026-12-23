/** Generate an inspectable, reproducible example of a Safar export.
 * Read only the published on-device databases, even on a connected build host. */
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { convention } from '../src/astro/rules'
import { parseJourney } from '../src/storage/local'
import { renderTravelFile } from '../src/storage/travelFile'
import { crossingTimes } from '../src/travel/events'
import { findFlights } from '../src/travel/findFlights'
import { journeyGPX } from '../src/travel/gpx'
import { withLayovers } from '../src/travel/path'
import { primaryEvent } from '../src/travel/presentation'
import type { Journey } from '../src/travel/types'

const original = globalThis.fetch
globalThis.fetch = async (path) => {
  const name = String(path)
  assert.ok(/^\.\/data\/[a-z0-9./-]+$/i.test(name) && !name.includes('..'))
  return new Response(await readFile('public/' + name.slice(2)))
}
async function sector(date: string, from: string, to: string) {
  const result = await findFlights(
    { number: 'SQ25', date },
    { online: false, signal: new AbortController().signal },
  )
  const leg = result.legs.find((l) => l.from.code === from && l.to.code === to)
  assert.ok(leg?.alternatives?.length)
  assert.equal(leg.evidence?.date, '2026-12-19')
  return leg
}
try {
  const legs = withLayovers([
    await sector('2027-01-21', 'JFK', 'FRA'),
    await sector('2027-01-22', 'FRA', 'SIN'),
  ])
  const rules = convention()
  const trip: Journey = {
    version: 1,
    id: 'sample-sq25',
    name: 'Sample trip · New York to Singapore via Frankfurt',
    savedAt: Date.UTC(2026, 11, 23),
    rules,
    legs,
    events: crossingTimes(legs, rules),
  }
  // The checked-in PNG is the actual in-app canvas for this forecast.
  // Flag a shifted flight or changed crossing before the illustration falls out of sync.
  const markers = trip.events.filter((e) => primaryEvent(e.key))
  assert.deepEqual(
    markers.map(({ key, point }) => [key, +point.lat.toFixed(2), +point.lon.toFixed(2)]),
    [
      ['fajr', 52.5, -10.94],
      ['sunrise', 51.11, 2.12],
      ['dhuhr', 49.23, 15.07],
      ['asr', 43.74, 29.25],
      ['maghrib', 40.23, 46.69],
      ['isha', 37.86, 55.86],
      ['fajr', 1.14, 103.33],
    ],
  )
  const json = JSON.stringify(trip)
  assert.equal(parseJourney(json).legs.length, 3)
  const [img, script] = await Promise.all([
    readFile('public/art/jfk-fra-sin.png', 'base64'),
    readFile('public/travel-script.js', 'utf8'),
  ])
  const html = renderTravelFile(
    trip,
    { twelve: false, feet: false },
    'data:image/png;base64,' + img,
    script,
  )
  await mkdir('public/examples', { recursive: true })
  await Promise.all([
    writeFile('public/examples/sq25.html', html),
    writeFile('public/examples/sq25.json', json),
    writeFile('public/examples/sq25.gpx', journeyGPX(trip)),
  ])
} finally {
  globalThis.fetch = original
}
