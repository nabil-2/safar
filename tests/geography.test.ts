import test from 'node:test'
import assert from 'node:assert/strict'
import { qibla, distance, interpolate, alignment } from '../src/geo/geometry'
import {
  candidates,
  clock,
  instant,
  localDate,
  shiftDate,
  zoneAt,
  zoneLabel,
} from '../src/geo/time'
import { HOUR } from '../src/astro/math'
import { passage } from '../src/astro/sun'

test('Civil time conversion detects skipped and ambiguous clock hours', () => {
  assert.equal(candidates('2025-03-30', '02:30', 'Europe/Berlin').length, 0)
  const twice = candidates('2025-10-26', '02:30', 'Europe/Berlin')
  assert.equal(twice.length, 2)
  assert.equal(twice[1] - twice[0], HOUR)
  assert.equal(localDate(twice[0], 'Europe/Berlin'), '2025-10-26')
  assert.equal(clock(twice[1], 'Europe/Berlin'), '02:30')
  assert.equal(zoneLabel(twice[1], 'Asia/Kathmandu'), 'UTC+5:45')
  assert.equal(shiftDate('2024-02-28', 1), '2024-02-29')
  assert.equal(shiftDate('2024-12-31', 1), '2025-01-01')
  assert.throws(() => instant('2026-02-30', '12:00', 'Europe/Berlin'))
  assert.equal(candidates('2011-12-30', '12:00', 'Pacific/Apia').length, 0)
  assert.equal(zoneAt({ lat: 52.52, lon: 13.405 }), 'Europe/Berlin')
})

test('Geodesics take the short way across the date line and handle antipodes', () => {
  const a = { lat: 10, lon: 179 },
    b = { lat: 10, lon: -179 }
  const mid = interpolate(a, b, 0.5)
  assert.ok(Math.abs(mid.lon) > 179.99)
  assert.ok(distance(a, b) < 220)
  assert.ok(distance(mid, b) < 110)
  const anti = interpolate({ lat: 0, lon: 0 }, { lat: 0, lon: 180 }, 0.5)
  assert.equal(anti.lon, 90)
})

test('Qibla uses true north and recognizes singular bearings', () => {
  const p = { lat: 52.52, lon: 13.405 }
  assert.ok(Math.abs(qibla(p).degrees! - 136.7) < 0.5)
  assert.equal(qibla({ lat: 90, lon: 12 }).degrees, null)
  assert.equal(
    qibla({ lat: 21 + 25 / 60 + 21 / 3600, lon: 39 + 49 / 60 + 34.3 / 3600 }).degrees,
    null,
  )
  assert.ok(alignment(p, passage(Date.UTC(2026, 4, 10, 12), p.lon)) != null)
})
