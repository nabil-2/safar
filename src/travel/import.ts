import { lerp, type Coordinate } from '../astro/math'
import { distance, validPoint } from '../geo/geometry'
import { asPlace } from '../geo/places'
import { elevation, horizon } from '../geo/terrain'
import { checked } from './path'
import { safarGPX } from './gpx'
import type { Leg, TrackPoint } from './types'

export interface RawPoint extends Coordinate {
  t?: number
  altitude?: number
  ground?: number
  horizon?: number
  gap?: boolean
}

function numeric(s: string | null | undefined) {
  return s?.trim() ? Number(s) : undefined
}

function timestamp(s: string | null | undefined) {
  if (!s?.trim()) return
  const str = s.trim()
  if (/^\d{10}(\.\d+)?$/.test(str)) return Math.round(+str * 1000)
  if (/^\d{13}$/.test(str)) return +str
  if (!/T.*(?:Z|[+-]\d\d:?\d\d)$/i.test(str) || !Number.isFinite(Date.parse(str)))
    throw new Error('Use ISO dates with a time zone, such as 2026-03-20T08:30:00Z.')
  return Date.parse(str)
}

function fromXML(text: string): RawPoint[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Error('Remove custom XML entities before importing.')
  const xml = new DOMParser().parseFromString(text, 'application/xml')
  if (xml.querySelector('parsererror')) throw new Error('Invalid XML track.')
  const elements = (root: Document | Element, tag: string) =>
    Array.from(root.getElementsByTagNameNS('*', tag))
  const track = elements(xml, 'trkpt')
  const rows = track.length ? track : elements(xml, 'rtept')
  if (rows.length)
    return rows.map((node, i) => {
      const segment = i > 0 && rows[i - 1].parentNode !== node.parentNode
      const extension = (field: string) =>
        numeric(node.getElementsByTagNameNS(safarGPX, field)[0]?.textContent)
      const gap = extension('gap')
      return {
        lat: numeric(node.getAttribute('lat')) ?? NaN,
        lon: numeric(node.getAttribute('lon')) ?? NaN,
        t: timestamp(elements(node, 'time')[0]?.textContent),
        altitude: numeric(elements(node, 'ele')[0]?.textContent),
        ground: extension('ground'),
        horizon: extension('horizon'),
        gap: gap == null ? segment : Boolean(gap),
      }
    })
  const times = elements(xml, 'when')
  const coords = elements(xml, 'coord')
  if (coords.length)
    return coords.map((n, i) => {
      const [lon, lat, altitude] = n.textContent!.trim().split(/\s+/).map(Number)
      return { lat, lon, altitude, t: timestamp(times[i]?.textContent) }
    })
  return elements(xml, 'LineString').flatMap((node) => {
    const values = elements(node, 'coordinates')[0]?.textContent?.trim().split(/\s+/) || []
    return values.map((v) => {
      const [lon, lat, altitude] = v.split(',').map(Number)
      return { lon, lat, altitude }
    })
  })
}

function fromCSV(text: string): RawPoint[] {
  const rows = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
    .filter((s) => s.trim())
  const split = (s: string) => s.split(/[,;\t]/).map((v) => v.trim().replace(/^"|"$/g, ''))
  const header = split(rows.shift() || '').map((s) => s.toLowerCase().replace(/\s+/g, '_'))
  return rows.map((line) => {
    const values = split(line)
    const col = (...keys: string[]) => values[header.findIndex((k) => keys.includes(k))]
    const z = numeric(col('altitude_ft', 'alt_ft'))
    return {
      lat: numeric(col('lat', 'latitude')) ?? NaN,
      lon: numeric(col('lon', 'lng', 'longitude')) ?? NaN,
      altitude:
        z != null
          ? z * 0.3048
          : numeric(col('altitude_m', 'altitude', 'ele', 'elevation', 'elevation_m', 'alt')),
      ground: numeric(col('ground_m', 'ground')),
      horizon: numeric(col('horizon_m', 'horizon')),
      t: timestamp(
        col('time', 'utc', 'timestamp', 'time_utc', 'timestamp_utc', 'datetime', 'date_time'),
      ),
      gap: /^(1|true|yes)$/i.test(col('gap', 'interpolated') || ''),
    }
  })
}
type GeoLine = { type: string; coordinates: number[][] }
interface GeoFeature {
  geometry: GeoLine
  properties?: { coordTimes?: string[]; times?: string[] }
}
function fromGeoJson(text: string): RawPoint[] {
  const geo = JSON.parse(text) as { type: string; features?: GeoFeature[] } & GeoFeature & GeoLine
  const features: GeoFeature[] = geo.features || [geo.geometry ? geo : { geometry: geo }]
  return features.flatMap((f, i) => {
    if (f.geometry?.type !== 'LineString') return []
    const times = f.properties?.coordTimes || f.properties?.times
    return f.geometry.coordinates.map(([lon, lat, altitude], j) => ({
      lat,
      lon,
      altitude,
      t: timestamp(times?.[j]),
      gap: i > 0 && j === 0,
    }))
  })
}

export function parseTrack(text: string): RawPoint[] {
  const s = text.trim()
  const rows = s.startsWith('<') ? fromXML(s) : s.startsWith('{') ? fromGeoJson(s) : fromCSV(s)
  if (rows.length < 2 || !rows.every(validPoint))
    throw new Error('Provide at least two valid positions with latitude and longitude.')
  if (
    rows.some((p) =>
      [p.altitude, p.ground, p.horizon].some((x) => x != null && !Number.isFinite(x)),
    )
  )
    throw new Error('Check the altitude columns for missing units or invalid numbers.')
  const timestamps = rows.flatMap((p) => (p.t == null ? [] : [p.t]))
  if (timestamps.some((t, i) => i > 0 && t <= timestamps[i - 1]))
    throw new Error('Track timestamps must increase. Check duplicates and time zones.')
  return rows
}

export function trackLeg(
  rows: RawPoint[],
  title: string,
  start?: number,
  end?: number,
  eye = 0,
): Leg {
  const prev = rows[0],
    last = rows.at(-1)!
  const firstTime = start ?? prev.t,
    lastTime = end ?? last.t
  if (firstTime == null || lastTime == null || lastTime <= firstTime)
    throw new Error('Set departure and arrival times for this track.')
  const weights = [0]
  for (let i = 1; i < rows.length; i++)
    weights.push(weights[i - 1] + Math.max(0.000001, distance(rows[i - 1], rows[i])))
  const times = rows.map((p) => p.t)
  times[0] = prev.t ?? firstTime
  times[times.length - 1] = last.t ?? lastTime
  for (let i = 1; i < rows.length - 1;) {
    if (times[i] != null) {
      i++
      continue
    }
    const a = i - 1
    let j = i
    while (times[j] == null) j++
    for (; i < j; i++)
      times[i] = lerp(times[a]!, times[j]!, (weights[i] - weights[a]) / (weights[j] - weights[a]))
  }
  const elapsed = times.at(-1)! - times[0]!
  const hasHeight = rows.some((p) => p.altitude != null)
  const points: TrackPoint[] = rows.map((p, i) => {
    const ground = p.ground ?? elevation(p)
    const altitude = (p.altitude ?? ground) + eye
    return {
      lat: p.lat,
      lon: p.lon,
      ground,
      altitude,
      horizon: p.horizon ?? horizon(p, altitude, Math.min(altitude, ground)),
      t: lerp(firstTime, lastTime, (times[i]! - times[0]!) / elapsed),
      gap: p.gap,
    }
  })
  // Preserve recorded heights across holes. Time interpolation also handles
  // a stationary observer (for example a vertical ascent).
  for (let i = 1; i < rows.length - 1;) {
    if (rows[i].altitude != null || !hasHeight) {
      i++
      continue
    }
    const a = i - 1
    let j = i
    while (j < rows.length - 1 && rows[j].altitude == null) j++
    for (; i < j; i++) {
      const p = points[i]
      p.altitude = lerp(
        points[a].altitude,
        points[j].altitude,
        (p.t - points[a].t) / (points[j].t - points[a].t),
      )
      p.horizon = rows[i].horizon ?? horizon(p, p.altitude, Math.min(p.ground, p.altitude))
      p.gap = true
    }
    points[j].gap = true
  }
  const from = asPlace(prev, 'Track start'),
    to = asPlace(last, 'Track end')
  from.ground = points[0].ground
  to.ground = points.at(-1)!.ground
  const notes = []
  if (rows.some((x) => x.t == null))
    notes.push('Missing clock times are estimated by distance between timed points.')
  if (!hasHeight) notes.push('No recorded heights. Ground estimates use the offline terrain grid.')
  else if (rows.some((p) => p.altitude == null))
    notes.push('Missing heights are estimated from adjacent points and terrain.')
  return checked({ mode: 'track', source: 'import', label: title, from, to, points, notes })
}
