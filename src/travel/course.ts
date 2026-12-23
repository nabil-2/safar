import { clamp, norm, wrap, SECOND, type Coordinate } from '../astro/math'
import { bearing, distance, qibla, validPoint } from '../geo/geometry'
import { along, betweenPoints, endOf, startOf } from './path'
import type { Leg, TrackPoint } from './types'

/** Direction along the planned track, clockwise from true north. A stop
 * has no course. At the endpoint use the reciprocal of the reverse bearing. */
export function travelCourse(leg: Leg, t: number) {
  if (leg.mode === 'layover') return null
  const p = along(leg.points, t)
  if (Math.abs(p.lat) === 90) return null
  if (t < endOf(leg)) {
    const after = along(leg.points, Math.min(endOf(leg), t + 5 * SECOND))
    if (distance(p, after) < 0.001) return null
    return bearing(p, after)
  }
  const before = along(leg.points, Math.max(startOf(leg), t - 5 * SECOND))
  if (distance(p, before) < 0.001) return null
  const reverse = bearing(p, before)
  return reverse == null ? null : norm(reverse + 180)
}

export function relativeQibla(degrees: number | null, course: number | null) {
  if (degrees == null || course == null) return null
  const relative = wrap(degrees - course)
  const angle = Math.round(Math.abs(relative))
  if (!angle) return 'Straight ahead'
  if (angle === 180) return 'Directly behind'
  return angle + '° ' + (relative < 0 ? 'left' : 'right') + ' of travel'
}

export function facing(leg: Leg, point: TrackPoint) {
  const course = travelCourse(leg, point.t)
  const direction = qibla(point).degrees
  return {
    course,
    direction,
    turn: direction == null || course == null ? null : wrap(direction - course),
  }
}

/** Project onto each great-circle arc. At a revisit or layover, prefer
 * the closest time among points within one metre of the best distance. */
export function nearestOnTrip(legs: Leg[], fix: Coordinate, now: number) {
  if (!validPoint(fix) || !legs.length) throw new Error('A location and route are required.')
  let best = { point: legs[0].points[0], km: Infinity, index: 0 }
  const consider = (point: TrackPoint, index: number) => {
    const km = distance(point, fix),
      diff = km - best.km
    if (
      diff < -0.001 ||
      (Math.abs(diff) <= 0.001 && Math.abs(now - point.t) < Math.abs(now - best.point.t))
    )
      best = { point, km, index }
  }
  const arc = (a: TrackPoint, b: TrackPoint, index: number) => {
    const span = distance(a, b)
    if (span < 1e-6) {
      if (a.t < now && now < b.t) consider(betweenPoints(a, b, now), index)
      return
    }
    if (span > 19999) {
      const middle = betweenPoints(a, b, (a.t + b.t) / 2)
      arc(a, middle, index)
      arc(middle, b, index)
      return
    }
    const heading = bearing(a, b),
      toFix = bearing(a, fix)
    if (heading == null || toFix == null) return
    const radius = 6371.0088
    const d = distance(a, fix) / radius
    const projected =
      Math.atan2(Math.sin(d) * Math.cos(((toFix - heading) * Math.PI) / 180), Math.cos(d)) * radius
    if (projected <= 0 || projected >= span) return
    const t = a.t + (b.t - a.t) * clamp(projected / span, 0, 1)
    consider(betweenPoints(a, b, t), index)
  }
  for (const [index, leg] of legs.entries()) {
    for (const [i, p] of leg.points.entries()) {
      consider(p, index)
      if (i) arc(leg.points[i - 1], p, index)
    }
  }
  return best
}
