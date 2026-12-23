import { clamp, HOUR, lerp, MIN, type Coordinate } from '../astro/math'
import { distance, interpolate, validPoint } from '../geo/geometry'
import { elevation, horizon } from '../geo/terrain'
import type { Leg, Place, TrackPoint } from './types'

export const startOf = (leg: Leg) => leg.points[0].t
export const endOf = (leg: Leg) => leg.points[leg.points.length - 1].t
export const firstTime = (legs: Leg[]) => startOf(legs[0])
export const lastTime = (legs: Leg[]) => endOf(legs[legs.length - 1])
export const shortName = (p: Place) => p.code || p.name.split(',')[0]

export function trackKm(points: Coordinate[]) {
  return points.slice(1).reduce((s, p, i) => s + distance(p, points[i]), 0)
}

export function checked(leg: Leg): Leg {
  const { points } = leg
  if (points.length < 2) throw new Error('A leg needs at least two positions.')
  let t = -Infinity
  for (const p of points) {
    if (
      !validPoint(p) ||
      ![p.t, p.altitude, p.ground, p.horizon].every(Number.isFinite) ||
      !Number.isFinite(new Date(p.t).getTime())
    )
      throw new Error('Invalid position, height or time on this route.')
    if (p.t <= t) throw new Error('Each point must occur after the previous point.')
    t = p.t
  }
  return { ...leg, km: leg.km ?? trackKm(points) }
}

export function betweenPoints(a: TrackPoint, b: TrackPoint, t: number): TrackPoint {
  if (t <= a.t) return a
  if (t >= b.t) return b
  const p = (t - a.t) / (b.t - a.t)
  return {
    ...interpolate(a, b, p),
    t,
    ground: lerp(a.ground, b.ground, p),
    altitude: lerp(a.altitude, b.altitude, p),
    horizon: lerp(a.horizon, b.horizon, p),
    gap: b.gap,
  }
}

export function along(points: TrackPoint[], t: number) {
  let lo = 0,
    hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (points[mid].t <= t) lo = mid
    else hi = mid
  }
  return betweenPoints(points[lo], points[hi], t)
}

export function where(legs: Leg[], time: number) {
  const i = legs.findIndex((leg) => endOf(leg) >= time)
  const index = i === -1 ? legs.length - 1 : i
  return { point: along(legs[index].points, time), leg: legs[index], index }
}

export function groundPoint(
  p: Coordinate,
  t: number,
  ground: number,
  height: number,
  read?: (q: Coordinate) => number,
): TrackPoint {
  const altitude = ground + height
  return {
    lat: p.lat,
    lon: p.lon,
    ground,
    t,
    altitude,
    horizon: horizon(p, altitude, ground, read),
  }
}

export function pause(a: Leg, b: Leg): Leg | null {
  const from = a.to,
    to = b.from,
    start = endOf(a),
    end = startOf(b)
  if (end < start)
    throw new Error(
      'This departure is before the previous arrival. Check the local dates and time zones.',
    )
  const km = distance(from, to)
  if (km > 10 && (!to.code || to.code !== from.code)) {
    throw new Error(
      'Add a connecting leg from ' + shortName(from) + ' to ' + shortName(to) + ' first.',
    )
  }
  if (end === start) return null
  const points = [a.points[a.points.length - 1]]
  const ramp = Math.min(2 * MIN, (end - start) / 4)
  points.push(
    groundPoint(from, start + ramp, from.ground, 1.7),
    groundPoint(to, end - ramp, to.ground, 1.7),
    b.points[0],
  )
  return { mode: 'layover', source: 'wait', from, to, points, km: 0 }
}

export function withLayovers(legs: Leg[]) {
  const result: Leg[] = []
  for (const leg of legs.filter((v) => v.source !== 'wait')) {
    if (result.length) {
      const stop = pause(result[result.length - 1], leg)
      if (stop) result.push(stop)
    }
    result.push(leg)
  }
  return result
}

/** Retain relative timing and altitude, for an observed path with a different
 * local departure time or a journey for which the traveller supplies times. */
export function retime(leg: Leg, start: number, end: number): Leg {
  if (!(end > start)) throw new Error('Arrival must be after departure.')
  const old = startOf(leg),
    scale = (end - start) / (endOf(leg) - old)
  const toTime = (v: number) => start + (v - old) * scale
  const points = leg.points.map((p) => ({ ...p, t: toTime(p.t) }))
  return checked({
    ...leg,
    points,
    evidence: leg.evidence
      ? {
          ...leg.evidence,
          gapMinutes: Math.round(leg.evidence.gapMinutes * scale),
          borrowedMinutes: Math.round((leg.evidence.borrowedMinutes ?? 0) * scale),
          modelledMinutes: Math.round((leg.evidence.modelledMinutes ?? 0) * scale),
        }
      : undefined,
    directions: leg.directions?.map((d) => ({ ...d, t: toTime(d.t) })),
  })
}

export function estimateAirDuration(from: Place, to: Place) {
  return Math.round(((distance(from, to) / 850) * 60 + 32) / 5) * 5
}

export function greatCircleFlight(
  from: Place,
  to: Place,
  start: number,
  end: number,
  cruise: number,
  label?: string,
): Leg {
  const span = end - start
  if (span <= 0) throw new Error('Arrival must be after departure.')
  if (distance(from, to) < 0.1) throw new Error('Choose a different arrival airport.')
  if (cruise <= Math.max(from.ground, to.ground))
    throw new Error('Cruise altitude must be above both airports.')
  const n = Math.max(24, Math.ceil(span / (2 * MIN)))
  const up = Math.min(0.38, (22 * MIN) / span),
    down = Math.min(0.38, (26 * MIN) / span)
  const cruiseSpeed = 1 / (1 - 0.32 * (up + down))
  const points: TrackPoint[] = []
  for (let i = 0; i <= n; i++) {
    const f = i / n
    // Ramp speed at each end while preserving both boundary conditions.
    const ramp = (x: number, k: number) => cruiseSpeed * (0.36 * x + (0.32 * x * x) / k)
    const fraction =
      f < up ? ramp(f, up) : f > 1 - down ? 1 - ramp(1 - f, down) : cruiseSpeed * (f - 0.32 * up)
    const p = interpolate(from, to, fraction)
    const ground = i === 0 ? from.ground : i === n ? to.ground : elevation(p)
    const alt =
      f < up
        ? lerp(from.ground, cruise, 1 - (1 - f / up) ** 1.5)
        : f > 1 - down
          ? lerp(to.ground, cruise, (1 - f) / down)
          : cruise
    const altitude = Math.max(alt, ground)
    points.push({
      ...p,
      t: lerp(start, end, f),
      ground,
      altitude,
      horizon: horizon(p, altitude, ground),
    })
  }
  return checked({
    mode: 'flight',
    source: 'airports',
    from,
    to,
    label,
    points,
    notes: ['Great-circle estimate with modelled climb and descent. Actual tracks and winds vary.'],
  })
}

/** Manual land and rail itineraries. Allocate elapsed time by distance.
 * Stops with dwell times are represented by separate legs and pauses. */
export function viaLeg(
  stops: Place[],
  start: number,
  end: number,
  height: number,
  mode: 'road' | 'rail' | 'bus' | 'track',
): Leg {
  const total = trackKm(stops)
  if (stops.length < 2 || total <= 0) throw new Error('Select at least two distinct stops.')
  const points: TrackPoint[] = []
  let covered = 0
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1],
      b = stops[i],
      d = distance(a, b)
    if (d === 0) continue
    const n = Math.max(1, Math.ceil(d / 3))
    for (let j = points.length ? 1 : 0; j <= n; j++) {
      const p = interpolate(a, b, j / n)
      const t = lerp(start, end, clamp((covered + (d * j) / n) / total, 0, 1))
      const ground = j === 0 ? a.ground : j === n ? b.ground : elevation(p)
      points.push(groundPoint(p, t, ground, height))
    }
    covered += d
  }
  return checked({
    mode,
    source: 'waypoints',
    from: stops[0],
    to: stops.at(-1)!,
    points,
    notes: [
      'Straight segments between stops at average speed. Import a timed track for detailed geometry.',
    ],
  })
}

export function defaultEnd(from: Place, to: Place, mode: Leg['mode'], start: number) {
  const km = distance(from, to)
  const speed = mode === 'road' ? 75 : mode === 'rail' ? 135 : 55
  return (
    start +
      (mode === 'flight'
        ? estimateAirDuration(from, to) * MIN
        : Math.max(5 * MIN, Math.round((km / speed) * 60) * MIN)) || start + HOUR
  )
}
