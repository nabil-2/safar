import assert from 'node:assert/strict'
import test from 'node:test'
import { HOUR } from '../src/astro/math'
import { facing, nearestOnTrip, relativeQibla, travelCourse } from '../src/travel/course'
import { checked } from '../src/travel/path'
import type { Leg } from '../src/travel/types'

const start = { name: 'West', zone: 'UTC', lat: 0, lon: 178, ground: 0, altitude: 60, horizon: 0 }
const end = { ...start, name: 'East', lon: -178, altitude: 120 }
const leg: Leg = checked({
  mode: 'track',
  source: 'import',
  from: start,
  to: end,
  points: [
    { ...start, t: 0 },
    { ...end, t: HOUR },
  ],
})

test('Nearest position projects onto an arc crossing the antimeridian and interpolates its height', () => {
  const found = nearestOnTrip([leg], { lat: 0.1, lon: -180 }, 0)
  assert.ok(Math.abs(found.point.t - 1800000) < 1)
  assert.ok(Math.abs(Math.abs(found.point.lon) - 180) < 1e-6)
  assert.ok(Math.abs(found.point.altitude - 90) < 1e-6)
  assert.ok(Math.abs(found.km - 11.12) < 0.01)
  assert.ok(Math.abs(travelCourse(leg, found.point.t)! - 90) < 1e-6)
  assert.ok(Math.abs(travelCourse(leg, HOUR)! - 90) < 1e-6)
})
test('At repeated locations prefer the nearest time, including a stationary layover', () => {
  const stop: Leg = {
    ...leg,
    from: end,
    mode: 'layover',
    source: 'wait',
    points: [
      { ...end, t: HOUR },
      { ...end, t: HOUR * 2 },
    ],
  }
  const back: Leg = {
    ...leg,
    to: start,
    from: end,
    points: [
      { ...end, t: HOUR * 2 },
      { ...start, t: HOUR * 3 },
    ],
  }
  const route = [leg, stop, back]
  const waiting = nearestOnTrip(route, end, HOUR * 1.5)
  assert.equal(waiting.index, 1)
  assert.equal(waiting.point.t, HOUR * 1.5)
  assert.equal(travelCourse(stop, waiting.point.t), null)
  assert.equal(nearestOnTrip(route, start, HOUR * 3).index, 2)
  assert.equal(facing(back, back.points[0]).course, 270)
  assert.equal(relativeQibla(10, 350), '20° right of travel')
  assert.equal(relativeQibla(350, 10), '20° left of travel')
  assert.equal(relativeQibla(null, 0), null)
})
