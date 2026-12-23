import { DAY, HOUR, MIN, clamp } from '../astro/math'
import { displayTime, schedule, type Moment, type Times } from '../astro/schedule'
import { rounded, type Rules, type EventKey } from '../astro/rules'
import { atZone } from './presentation'
import { along, endOf, startOf } from './path'
import type { Crossing, Leg, TrackPoint } from './types'

export const travelKeys: EventKey[] = [
  'imsak',
  'fajr',
  'isfar',
  'sunrise',
  'ishraq',
  'dahwa',
  'istiwa',
  'transit',
  'dhuhr',
  'asr',
  'asr1',
  'asr2',
  'isfirar',
  'sunset',
  'maghrib',
  'stars',
  'red',
  'white',
  'isha',
  'third',
  'half',
  'lastThird',
  'midnight',
]

interface Sample {
  point: TrackPoint
  times: Times
}

/** Solve t = prayerTime(observer(t)), in UTC. Pick the closest instance of
 * each event near a solar-day boundary. This also covers a date-line change
 * and a traveller moving west faster than the rotation of the Earth. */
function sample(leg: Leg, t: number, rules: Rules): Sample {
  const point = along(leg.points, t)
  const times = schedule(point, t, rules)
  const phase = t - times.transit.time!
  if (Math.abs(phase) > 3 * HOUR) {
    const other = schedule(point, times.transit.time! + Math.sign(phase) * DAY, rules)
    for (const k of travelKeys) {
      const current = times[k].time,
        v = other[k].time
      if (v != null && (current == null || Math.abs(t - v) < Math.abs(t - current)))
        times[k] = other[k]
    }
  }
  return { point, times }
}

function event(
  key: EventKey,
  value: Sample,
  idx: number,
  leg: Leg,
  rules: Rules,
  direction: Crossing['direction'],
): Crossing {
  const { point, times } = value
  const basis = times[key].basis
  return {
    key,
    t: point.t,
    // A genuine crossing uses the calendar's presentation, including its
    // precautionary Imsak + Fajr cap. A discontinuity has no local root.
    display:
      direction === 'rule-change'
        ? rounded(point.t, basis === 'cutoff' ? 'imsak' : key, rules.rounding)
        : displayTime(times, key, rules)!,
    point,
    basis,
    skippedOffset: times[key].skippedOffset,
    conflict: times[key].conflict,
    direction,
    leg: idx,
    zone: atZone(point, leg),
  }
}

function root(left: Sample, right: Sample, key: EventKey, read: (t: number) => Sample) {
  const residual = (s: Sample) => s.point.t - s.times[key].time!
  let a = residual(left),
    b = residual(right)
  if (Math.abs(a) < 1) return left
  if (Math.abs(b) < 1) return right
  // Safeguarded secant. A missing event cannot supply a root. Switches
  // between high-latitude rules are recognized separately by their residual.
  for (let n = 0; n < 32 && right.point.t - left.point.t > 50; n++) {
    const span = right.point.t - left.point.t
    const t = left.point.t + span * clamp(-a / (b - a), 0.15, 0.85)
    const test = read(t)
    if (test.times[key].time == null) return null
    const f = residual(test)
    if (Math.abs(f) < 20) return test
    if (a > 0 === f > 0) {
      left = test
      a = f
    } else {
      right = test
      b = f
    }
  }
  return Math.abs(a) < Math.abs(b) ? left : right
}

function brackets(t1: number, a: Moment, t2: number, b: Moment) {
  if (a.time == null || b.time == null) return false
  // A change to the following/preceding day's event can change sign too.
  if (Math.abs(a.time - b.time) > 12 * HOUR) return false
  return (t1 - a.time) * (t2 - b.time) <= 0
}

export function crossingTimes(legs: Leg[], rules: Rules) {
  const out: Crossing[] = []
  const recent = new Map<EventKey, number>()
  for (const [idx, leg] of legs.entries()) {
    const knots = new Set<number>([startOf(leg), endOf(leg)])
    const step = leg.mode === 'layover' ? 30 * MIN : MIN
    for (let t = startOf(leg) + step; t < endOf(leg); t += step) knots.add(t)
    let last = leg.points[0]
    for (let i = 1; i < leg.points.length - 1; i++) {
      const p = leg.points[i],
        next = leg.points[i + 1],
        prev = leg.points[i - 1]
      const dip = (v: TrackPoint) => v.altitude - v.horizon
      const kink = (dip(p) - dip(prev)) * (dip(next) - dip(p)) <= 0
      if (
        leg.mode === 'layover' ||
        p.gap ||
        next.gap ||
        (kink && Math.max(Math.abs(dip(p) - dip(prev)), Math.abs(dip(next) - dip(p))) > 15) ||
        (Math.abs(dip(p) - dip(last)) > 75 && p.t - last.t > 12000)
      ) {
        knots.add(p.t)
        last = p
      }
    }
    const read = (t: number) => sample(leg, t, rules)
    let left = read(startOf(leg))
    for (const t of [...knots].sort((a, b) => a - b).slice(1)) {
      const right = read(t)
      for (const k of travelKeys) {
        const a = left.times[k],
          b = right.times[k]
        if (!brackets(left.point.t, a, t, b)) continue
        const hit = root(left, right, k, read)
        if (!hit) continue
        const when = hit.point.t
        if (Math.abs(when - (recent.get(k) ?? -Infinity)) < 1000) continue
        recent.set(k, when)
        const discontinuity = Math.abs(when - hit.times[k].time!) > 1000
        out.push(
          event(
            k,
            hit,
            idx,
            leg,
            rules,
            discontinuity
              ? 'rule-change'
              : t - b.time! > left.point.t - a.time!
                ? 'forward'
                : 'reverse',
          ),
        )
      }
      left = right
    }
  }
  return out.sort((a, b) => a.t - b.t)
}
