import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { wrap } from '../src/astro/math'
import { geographic, inversePolar, mapSheet, mercatorY, projectPolar } from '../src/geo/projection'
import { routeLayout } from '../src/storage/routeLayout'
import { along } from '../src/travel/path'

test('Polar views keep their geographic coordinates including the date line and both poles', () => {
  for (const sheet of [1, -1] as const) {
    for (const lat of [-90, -89.999, -86, -80, -60, 0, 45, 79, 85.05, 87, 89.999, 90]) {
      for (const lon of [-180, -179.99, -91, 0, 16.9, 90, 179.99, 180]) {
        const v = projectPolar(sheet, lat, lon)
        const pt = geographic(sheet, v.lat, v.lon)
        assert.ok(pt)
        assert.ok(Math.abs(lat - pt.lat) < 1e-8)
        if (Math.abs(lat) !== 90) assert.ok(Math.abs(wrap(lon - pt.lon)) < 1e-7)
        assert.ok(
          Math.abs(Math.hypot(v.lon, 360 * (mercatorY(v.lat) - 0.5)) - (90 - lat * sheet)) < 1e-8,
        )
      }
    }
    assert.equal(inversePolar(sheet, 179, 174), null)
    assert.equal(
      mapSheet([
        [
          { lat: 3, lon: -74 },
          { lat: 88 * sheet, lon: 123 },
        ],
      ]),
      sheet,
    )
  }
  assert.equal(mapSheet([[{ lat: 76, lon: 17 }]]), 0)
  assert.deepEqual(geographic(0, 42, 183), { lat: 42, lon: -177 })
})

const fix = (lat: number, lon: number, t: number) => ({
  lat,
  lon,
  t,
  altitude: 10000,
  ground: 0,
  horizon: 0,
})
test('Travel file taps and the moving pin agree across the date line and polar regions', () => {
  const across = [fix(0, 170, 0), fix(0, -170, 1000), fix(0, -160, 2000)]
  const view = routeLayout([across])
  const from = view.locate(0, across[0])
  const mid = view.locate(0, along(across, 500))
  const to = view.locate(0, across[1])
  assert.ok(from.x < mid.x && mid.x < to.x)
  assert.ok(Math.abs(view.nearest(mid.x, mid.y, 0) - 500) < 1e-6)
  for (const sign of [-1, 1]) {
    const path = [fix(sign * 81, 0, 0), fix(sign * 90, 0, 1000), fix(sign * 81, 180, 2000)]
    const polar = routeLayout([path])
    assert.equal(polar.sheet, sign)
    for (const t of [0, 500, 1000, 1500, 2000]) {
      const { x, y } = polar.locate(0, along(path, t))
      assert.ok(x > 0 && x < polar.w && y > 0 && y < polar.h)
      assert.ok(Math.abs(polar.nearest(x, y, 0) - t) < 1e-5)
    }
  }
})

test('Revisiting a place uses the nearer leg and preserves time within a stop', () => {
  const stop = [fix(0, 5, 1000), fix(0, 5, 4000)]
  const view = routeLayout([[fix(0, -5, 0), stop[0]], stop, [stop[1], fix(0, -5, 5000)]])
  const { x, y } = view.locate(1, stop[0])
  assert.equal(view.nearest(x, y, 2345), 2345)
  const halfway = view.locate(0, fix(0, 0, 500))
  for (const t of [500, 4500]) assert.ok(Math.abs(view.nearest(halfway.x, halfway.y, t) - t) < 1e-6)
})
