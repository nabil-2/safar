import test from 'node:test'
import assert from 'node:assert/strict'
import { HOUR, MIN } from '../src/astro/math'
import { convention, mainKeys } from '../src/astro/rules'
import { displayTime, schedule } from '../src/astro/schedule'
import { crossingTimes } from '../src/travel/events'
import { aroundJourney } from '../src/travel/around'
import { nextCrossing } from '../src/travel/presentation'
import { localDate } from '../src/geo/time'
import {
  along,
  checked,
  firstTime,
  greatCircleFlight,
  groundPoint,
  lastTime,
  viaLeg,
  withLayovers,
} from '../src/travel/path'
import type { Leg, Place } from '../src/travel/types'

const dubai: Place = { lat: 25.25, lon: 55.37, ground: 19, name: 'Dubai', zone: 'Asia/Dubai' }
const singapore: Place = {
  lat: 1.35,
  lon: 103.99,
  ground: 7,
  name: 'Singapore',
  zone: 'Asia/Singapore',
}
const frankfurt: Place = {
  lat: 50.03,
  lon: 8.56,
  ground: 111,
  name: 'Frankfurt',
  zone: 'Europe/Berlin',
}
const rules = convention()
const t = Date.parse('2026-03-20T04:30:00Z')
const flight = greatCircleFlight(frankfurt, dubai, t, t + 6 * HOUR, 11000)

test('Crossings are along a moving track at UTC times, with full climb and descent', () => {
  const results = crossingTimes([flight], rules)
  const midday = results.find((e) => e.key === 'dhuhr')!
  assert.ok(midday)
  assert.ok(midday.t > t && midday.t < t + 6 * HOUR)
  assert.ok(midday.point.altitude > 10000)
  assert.ok(midday.point.lon > frankfurt.lon && midday.point.lon < dubai.lon)
  for (const event of results) {
    const value = schedule(event.point, event.t, rules)[event.key].time
    assert.ok(value != null && Math.abs(event.t - value) < 500)
    assert.equal(event.direction, 'forward')
  }
})

test('Stationary journey agrees with fixed times, even during a 24-hour stop', () => {
  const a = Date.parse('2026-03-20T00:00Z')
  const morning = groundPoint(frankfurt, a, 111, 1.8)
  const leg: Leg = checked({
    mode: 'layover',
    source: 'wait',
    from: { ...frankfurt, zone: 'UTC' },
    to: { ...frankfurt, zone: 'UTC' },
    points: [morning, { ...morning, t: a + 24 * HOUR }],
  })
  const results = crossingTimes([leg], rules)
  assert.ok(results.every((e) => e.zone === 'UTC'))
  const fixed = schedule(morning, a + 12 * HOUR, rules)
  for (const key of mainKeys) {
    const list = results.filter((v) => v.key === key)
    assert.equal(list.length, 1)
    assert.ok(Math.abs(list[0].t - fixed[key].time!) < 100)
  }
})

test('A short late trip shows Isha and the next day’s Fajr without adding in-trip events', () => {
  const start = Date.parse('2026-03-20T22:40Z')
  const leg = viaLeg([frankfurt, { ...frankfurt, lat: 50.07 }], start, start + 40 * MIN, 1.7, 'bus')
  assert.equal(
    crossingTimes([leg], rules).filter((e) => mainKeys.some((k) => k === e.key)).length,
    0,
  )
  const [before, after] = aroundJourney({ legs: [leg], rules })
  assert.equal(before.prayer?.key, 'isha')
  assert.equal(after.prayer?.key, 'fajr')
  assert.equal(localDate(before.prayer!.time, before.zone), '2026-03-20')
  assert.equal(localDate(after.prayer!.time, after.zone), '2026-03-21')
  assert.ok(before.prayer!.gap > 0 && after.prayer!.gap > 0)
})

test('Nearby times use airport ground, distinguish sunrise and respect exact boundaries', () => {
  const site = { ...frankfurt, altitude: frankfurt.ground + 1.7, horizon: frankfurt.ground }
  const day = schedule(site, t + 6 * HOUR, rules)
  const airborne = { ...site, t: day.sunrise.time! + 30 * MIN, altitude: 1000, lat: 49.8 }
  const flightLeg = {
    ...flight,
    points: [airborne, ...flight.points.filter((p) => p.t > airborne.t)],
  }
  const [early, late] = aroundJourney({ legs: [flightLeg], rules })
  assert.equal(early.prayer?.key, 'fajr')
  assert.equal(early.prayer?.display, displayTime(day, 'fajr', rules))
  assert.equal(early.sunrise?.display, displayTime(day, 'sunrise', rules))
  assert.equal(late.zone, 'Asia/Dubai')
  const stationary: Leg = {
    ...flight,
    mode: 'track',
    to: frankfurt,
    points: [
      { ...site, t: day.dhuhr.time! },
      { ...site, t: day.asr.time! },
    ],
  }
  const [prev, next] = aroundJourney({ legs: [stationary], rules })
  assert.equal(prev.prayer?.key, 'fajr')
  assert.equal(next.prayer?.key, 'maghrib')
})

test('The arrival clock and solar day are local across the international date line', () => {
  const dep = { ...dubai, lat: -17, lon: 179, zone: 'Pacific/Fiji' }
  const arr = { ...dubai, lat: -17, lon: -179, zone: 'Pacific/Pago_Pago' }
  const start = Date.parse('2026-03-20T02:00Z')
  const leg = greatCircleFlight(dep, arr, start, start + HOUR, 5500)
  const [a, b] = aroundJourney({ legs: [leg], rules })
  assert.equal(localDate(a.prayer!.time, a.zone), '2026-03-20')
  assert.equal(localDate(b.prayer!.time, b.zone), '2026-03-19')
  assert.ok(a.prayer!.time < b.prayer!.time)
})

test('A climb after sunset can uncover the Sun, followed by another sunset', () => {
  const site = { ...dubai, ground: 0, altitude: 0, horizon: 0 }
  const sunset = schedule(site, t, rules).maghrib.time!
  const point = (m: number, height: number) => ({ ...site, t: sunset + m * MIN, altitude: height })
  const leg = checked({
    mode: 'flight',
    source: 'import',
    from: dubai,
    to: dubai,
    points: [point(-10, 0), point(1, 0), point(10, 11000), point(30, 11000)],
  })
  const events = crossingTimes([leg], rules).filter((e) => e.key === 'maghrib')
  assert.deepEqual(
    events.map((e) => e.direction),
    ['forward', 'reverse', 'forward'],
  )
  assert.ok(events[2].t - sunset > 10 * MIN)
  assert.match(nextCrossing(events, events[0].t)!.text, /Reverse crossing · Maghrib/)
  assert.equal(nextCrossing(events, events[1].t)!.event, events[2])
  assert.equal(nextCrossing(events, events[2].t), undefined)
})

test('Connections cover layovers, and reject time travel or a missing transfer', () => {
  const onward = greatCircleFlight(dubai, singapore, t + 10 * HOUR, t + 17 * HOUR, 10800)
  const legs = withLayovers([flight, onward])
  assert.equal(legs[1].mode, 'layover')
  assert.equal(lastTime(legs) - firstTime(legs), 17 * HOUR)
  assert.equal(withLayovers(legs).length, 3)
  assert.ok(crossingTimes(legs, rules).some((e) => e.leg === 1 && e.key === 'asr'))
  const early = greatCircleFlight(dubai, singapore, t + 5 * HOUR, t + 13 * HOUR, 10000)
  assert.throws(() => withLayovers([flight, early]))
  const wrong = greatCircleFlight(singapore, dubai, t + 7 * HOUR, t + 13 * HOUR, 10000)
  assert.throws(() => withLayovers([flight, wrong]))
})

test('Airport clock dates and date line wrapping do not generate false crossings', () => {
  const fiji = { ...dubai, lat: -17, lon: 179 }
  const samoa = { ...dubai, lat: -17, lon: -179 }
  const crossing = viaLeg(
    [fiji, samoa],
    Date.parse('2026-03-20T02:00Z'),
    Date.parse('2026-03-20T03:00Z'),
    2,
    'rail',
  )
  const midpoint = along(crossing.points, firstTime([crossing]) + 30 * MIN)
  assert.ok(Math.abs(midpoint.lon) > 179.99)
  assert.equal(
    crossingTimes([crossing], rules).filter((v) => v.key === 'maghrib' || v.key === 'fajr').length,
    0,
  )
})

test('The Fajr minute on a stopover respects the Imsak cap in the daily calendar', () => {
  const start = Date.parse('2026-05-03T00:00:00Z')
  const site = { ...frankfurt, name: 'Berlin', lat: 52.52, lon: 13.405, ground: 34 }
  const p = { ...site, t: start, altitude: 36, horizon: 0 }
  const wait = checked({
    from: site,
    to: site,
    mode: 'layover',
    source: 'wait',
    points: [p, { ...p, t: start + 6 * HOUR }],
  })
  const daily = schedule(p, start + 12 * HOUR, rules)
  const dawn = crossingTimes([wait], rules).find((e) => e.key === 'fajr')!
  assert.ok(Math.abs(dawn.t - daily.fajr.time!) < 50)
  assert.equal(dawn.display, displayTime(daily, 'fajr', rules))
  assert.equal(dawn.display, displayTime(daily, 'imsak', rules)! + rules.maxFajrDelay * MIN)
})
