import {
  asin,
  atan2,
  bisect,
  cos,
  DEG,
  HOUR,
  MIN,
  norm,
  sin,
  wrap,
  type Coordinate,
} from '../astro/math'
import { solarPosition } from '../astro/sun'

const EARTH_KM = 6371.0088
export const distanceLabel = (km: number) =>
  km < 1
    ? Math.round(km * 1000) + ' m'
    : km.toLocaleString('en-US', { maximumFractionDigits: km < 10 ? 1 : 0 }) + ' km'
const KAABA = { lat: 21 + 25 / 60 + 21 / 3600, lon: 39 + 49 / 60 + 34.3 / 3600 }

export function validPoint(p: Coordinate) {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lon) <= 180
  )
}

export function distance(a: Coordinate, b: Coordinate) {
  const d = sin((b.lat - a.lat) / 2) ** 2 + cos(a.lat) * cos(b.lat) * sin((b.lon - a.lon) / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(Math.max(0, d))))
}

export function bearing(a: Coordinate, b: Coordinate): number | null {
  const delta = b.lon - a.lon
  const y = sin(delta) * cos(b.lat)
  const x = cos(a.lat) * sin(b.lat) - sin(a.lat) * cos(b.lat) * cos(delta)
  return Math.hypot(x, y) < 1e-12 ? null : norm(atan2(y, x))
}

export function qibla(site: Coordinate) {
  return {
    km: distance(site, KAABA),
    degrees: Math.abs(site.lat) === 90 ? null : bearing(site, KAABA),
  }
}

/** Great-circle direct problem. Also used for the horizon sampling rings. */
export function destination(a: Coordinate, heading: number, km: number): Coordinate {
  const angle = km / EARTH_KM / DEG
  const lat = asin(sin(a.lat) * cos(angle) + cos(a.lat) * sin(angle) * cos(heading))
  const lon = wrap(
    a.lon + atan2(sin(heading) * sin(angle) * cos(a.lat), cos(angle) - sin(a.lat) * sin(lat)),
  )
  return { lat, lon }
}

export function interpolate(a: Coordinate, b: Coordinate, f: number): Coordinate {
  if (f <= 0) return { lat: a.lat, lon: a.lon }
  if (f >= 1) return { lat: b.lat, lon: b.lon }
  const angle = distance(a, b) / EARTH_KM
  if (angle < 1e-8)
    return { lat: a.lat + f * (b.lat - a.lat), lon: wrap(a.lon + f * wrap(b.lon - a.lon)) }
  if (Math.PI - angle < 1e-7) {
    // At an antipode there are infinitely many shortest arcs. Select one
    // through an equatorial waypoint, orthogonal to the origin vector.
    const via = { lat: 0, lon: wrap(a.lon + 90) }
    return f <= 0.5 ? interpolate(a, via, 2 * f) : interpolate(via, b, 2 * f - 1)
  }
  const u = Math.sin((1 - f) * angle),
    v = Math.sin(f * angle)
  const x = u * cos(a.lat) * cos(a.lon) + v * cos(b.lat) * cos(b.lon)
  const y = u * cos(a.lat) * sin(a.lon) + v * cos(b.lat) * sin(b.lon)
  const z = u * sin(a.lat) + v * sin(b.lat)
  return { lat: atan2(z, Math.hypot(x, y)), lon: atan2(y, x) }
}

export function coordinateText(p: Coordinate, precision = 3) {
  return (
    Math.abs(p.lat).toFixed(precision) +
    '°' +
    (p.lat < 0 ? 'S' : 'N') +
    ' ' +
    Math.abs(p.lon).toFixed(precision) +
    '°' +
    (p.lon < 0 ? 'W' : 'E')
  )
}

export function headingLabel(angle: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(norm(angle) / 45) % 8]
}

/** Daylight alignment with Qibla or an orthogonal/reverse direction, §5.1. */
export function alignment(site: Coordinate, noon: number) {
  const direction = qibla(site).degrees
  if (direction == null) return null
  const visible = (t: number) => solarPosition(t, site)
  const times: { time: number; offset: number }[] = []
  for (const offset of [0, 180, -90, 90]) {
    const delta = (t: number) => wrap(visible(t).azimuth - direction - offset)
    let t = noon - 12 * HOUR
    let y = delta(t)
    for (; t < noon + 12 * HOUR; t += 10 * MIN) {
      const z = delta(t + 10 * MIN)
      if (y * z <= 0 && Math.abs(y - z) < 90) {
        const time = bisect(delta, t, t + 10 * MIN)
        const p = visible(time)
        if (p.altitude > 0 && p.altitude < 89.99 && Math.abs(delta(time)) < 0.01)
          times.push({ time, offset })
      }
      y = z
    }
    if (times.length) return times[0]
  }
  return null
}
