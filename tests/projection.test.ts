import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { wrap } from '../src/astro/math'
import { geographic, inversePolar, mapSheet, mercatorY, projectPolar } from '../src/geo/projection'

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
