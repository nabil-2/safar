import { HOUR, lerp, MIN, mod, SECOND, type Coordinate } from '../astro/math'
import { distance, interpolate, validPoint } from '../geo/geometry'
import { candidates, localDate, offsetAt } from '../geo/time'
import { elevation, horizon } from '../geo/terrain'
import { along, checked, trackKm } from './path'
import type { Leg, Place, TrackPoint } from './types'

export interface Observation extends Coordinate {
  t: number
  altitude: number | null
  ground?: number
  gap?: boolean
}
export interface ObservationSet {
  from: Place
  to: Place
  call: string
  provider: 'adsb.lol' | 'adsb.aero'
  samples: Observation[]
}
export interface History {
  from: Place
  to: Place
  call: string
  provider: ObservationSet['provider']
  date: string
  start: number
  span: number
  km: number
  points: TrackPoint[]
  gaps: number
  gapMS: number
  dropped: number
  belowTerrain?: number
  bridges?: [number, number][]
}

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
/** Airline coordination seasons begin on the last Sundays of March
 * and October. January belongs to the winter which began the year before. */
export function scheduleSeason(date: string) {
  const y = Number(date.slice(0, 4))
  const boundary = (month: number) => {
    const last = new Date(Date.UTC(y, month, 31))
    last.setUTCDate(31 - last.getUTCDay())
    return last.toISOString().slice(0, 10)
  }
  if (date < boundary(2)) return y - 1 + 'W'
  return y + (date < boundary(9) ? 'S' : 'W')
}

/** When possible use flights flown within the same schedule. If the trip
 * is in a later season, use the most recent matching season with enough
 * comparable examples. Preserve the full pool for sparse services. */
function seasonalPaths(matches: History[], date: string) {
  if (matches.length < 4) return matches
  const season = scheduleSeason(date).slice(-1)
  const groups = new Map<string, History[]>()
  for (const record of matches) {
    const key = scheduleSeason(record.date)
    if (!key.endsWith(season)) continue
    const entries = groups.get(key) ?? []
    entries.push(record)
    groups.set(key, entries)
  }
  const options = [...groups.keys()].sort().reverse()
  for (const key of options) {
    const group = groups.get(key)!
    if (group.length >= 3) return group
  }
  return matches
}
const mad = (xs: number[], m: number) => median(xs.map((x) => Math.abs(x - m)))
const feasible = (a: Observation, b: Observation) => {
  const seconds = (b.t - a.t) / SECOND
  if (seconds <= 0 || distance(a, b) > 1 + 0.415 * seconds) return false
  return (
    a.altitude == null ||
    b.altitude == null ||
    Math.abs(b.altitude - a.altitude) <= 180 + 32 * seconds
  )
}

/** Remove spikes before interpolating to avoid chasing a bad receiver.
 * A null height can be bridged, a missing position is never fabricated as
 * (0,0). Times and distances stay in physical units throughout. */
export function cleanTrack(input: ObservationSet): History | null {
  const { from, to, provider, call } = input
  const sorted = input.samples
    .filter(
      (p) => validPoint(p) && Number.isFinite(p.t) && Number.isFinite(new Date(p.t).getTime()),
    )
    .sort((a, b) => a.t - b.t)
  if (sorted.length < 3) return null
  const keep: Observation[] = []
  let skipped = false
  for (let i = 0; i < sorted.length; i++) {
    const p = { ...sorted[i] }
    if (
      p.altitude != null &&
      (!Number.isFinite(p.altitude) || p.altitude < -500 || p.altitude > 17000)
    )
      p.altitude = null
    const prev = keep.at(-1),
      next = sorted[i + 1]
    if (prev) {
      if (p.t <= prev.t) continue
      if (!feasible(prev, p)) {
        if (feasible(prev, { ...p, altitude: null })) {
          // A barometer spike need not destroy a good horizontal fix.
          p.altitude = null
        } else {
          skipped = true
          continue
        }
      }
      if (next && feasible(prev, next) && !feasible({ ...p, altitude: null }, next)) {
        skipped = true
        continue
      }
      p.gap = !!(p.gap || skipped || (p.gap == null && p.t - prev.t > 5 * MIN))
    } else if (next && !feasible({ ...p, altitude: null }, next)) continue
    skipped = false
    keep.push(p)
  }
  if (keep.length < 3) return null
  const start = keep[0].t,
    end = keep.at(-1)!.t,
    span = end - start
  const direct = distance(from, to)
  if (
    span < 5 * MIN ||
    span > 24 * HOUR ||
    direct < 20 ||
    direct / (span / SECOND) > 0.4 ||
    distance(from, keep[0]) > 14 ||
    distance(to, keep.at(-1)!) > 14
  )
    return null
  const km = trackKm(keep)
  if (km > Math.max(1.7 * direct, direct + 350)) return null
  const dropped = input.samples.length - keep.length + keep.filter((x) => x.altitude == null).length
  if (dropped > input.samples.length * 0.6) return null
  if (keep[0].altitude == null) keep[0].altitude = from.ground
  if (keep.at(-1)!.altitude == null) keep.at(-1)!.altitude = to.ground
  if (
    Math.abs(keep[0].altitude! - from.ground) > 1400 ||
    Math.abs(keep.at(-1)!.altitude! - to.ground) > 1400
  )
    return null
  for (let i = 1; i < keep.length - 1;) {
    if (keep[i].altitude != null) {
      i++
      continue
    }
    const a = keep[i - 1]
    let j = i
    while (keep[j].altitude == null) j++
    const b = keep[j]
    b.gap = true
    for (; i < j; i++) {
      keep[i].altitude = lerp(a.altitude!, b.altitude!, (keep[i].t - a.t) / (b.t - a.t))
      keep[i].gap = true
    }
  }
  let gapMS = 0,
    gaps = 0
  const points: TrackPoint[] = []
  const bridges: [number, number][] = []
  let belowTerrain = 0
  function append(p: Observation, altitude: number) {
    // Prefer surveyed airport elevations to a coarse DEM at the runway.
    // Residual pressure error can put even good departure fixes underground.
    const airport = distance(p, from) < 3 ? from : distance(p, to) < 3 ? to : undefined
    const ground = Math.round(
      airport?.ground ??
        (p.ground != null && Number.isFinite(p.ground) && p.ground >= -500 && p.ground <= 9000
          ? p.ground
          : elevation(p)),
    )
    if (altitude < ground) {
      altitude = ground
      belowTerrain++
    }
    points.push({
      lat: p.lat,
      lon: p.lon,
      t: p.t,
      ground: Math.round(ground),
      altitude: Math.round(altitude),
      horizon: horizon(p, altitude, Math.min(altitude, ground)),
      gap: p.gap,
    })
  }
  for (const [i, p] of keep.entries()) {
    if (i > 0) {
      const prev = keep[i - 1],
        dt = p.t - prev.t
      if (p.gap) {
        gapMS += dt
        if (!prev.gap || i === 1) gaps++
        const intervals = Math.ceil(dt / (3 * MIN))
        if (dt >= 12 * MIN && intervals > 1)
          bridges.push([points.length - 1, points.length - 1 + intervals])
        for (let j = 1; j < intervals; j++) {
          const f = j / intervals
          const position = interpolate(prev, p, f)
          append(
            { ...position, t: lerp(prev.t, p.t, f), altitude: null, gap: true },
            lerp(prev.altitude!, p.altitude!, f),
          )
        }
      }
    }
    append(p, p.altitude!)
  }
  return {
    from,
    to,
    call,
    provider,
    date: localDate(start, from.zone),
    start,
    span,
    km,
    points,
    gaps,
    gapMS,
    dropped,
    belowTerrain,
    bridges,
  }
}

/** Reconstruct only the *interior* of long reception gaps. The two measured
 * boundary positions and altitudes are constraints. Clock-normalised profiles
 * must themselves be observed across the gap and close at both ends. */
export function bridgeHeights(track: History, peers: History[]) {
  const points = track.points.slice()
  const peak = Math.max(...points.map((p) => p.altitude))
  const donors = new Set<string>()
  let borrowed = 0,
    modelled = 0
  for (const [lo, hi] of track.bridges ?? []) {
    const a = points[lo],
      b = points[hi]
    const dt = b.t - a.t
    const sample = (h: History, t: number) =>
      along(h.points, h.start + ((t - track.start) * h.span) / track.span)
    const neighbours = peers.filter((h) => {
      if (
        h === track ||
        h.start === track.start ||
        h.from.code !== track.from.code ||
        h.to.code !== track.to.code ||
        Math.abs(h.span - track.span) > Math.max(12 * MIN, track.span * 0.18)
      )
        return false
      const start = sample(h, a.t),
        end = sample(h, b.t)
      const range = Math.max(32, Math.min(180, 0.04 * track.km))
      if (
        distance(start, a) > range ||
        distance(end, b) > range ||
        Math.abs(start.altitude - a.altitude) > 2400 ||
        Math.abs(end.altitude - b.altitude) > 2400
      )
        return false
      if (start.gap || end.gap) return false
      return !h.points.some((p) => p.gap && p.t > start.t && p.t < end.t)
    })
    const climb = dt >= 18 * MIN && Math.min(a.altitude, b.altitude) < 5600 && distance(a, b) > 130
    if (!neighbours.length && !climb) continue
    const ceiling = peak >= 7500 ? peak : Math.min(10973, 4300 + track.km * 7)
    const revised: TrackPoint[] = []
    for (let i = lo + 1; i < hi; i++) {
      const p = points[i],
        f = (p.t - a.t) / dt
      // Remove each donor's linear baseline, then add its departures from
      // that line to this flight's own measured endpoint interpolation.
      const relief = neighbours.map((h) => {
        const base = lerp(sample(h, a.t).altitude, sample(h, b.t).altitude, f)
        return sample(h, p.t).altitude - base
      })
      const z = neighbours.length
        ? lerp(a.altitude, b.altitude, f) + median(relief)
        : Math.max(
            p.altitude,
            Math.min(
              ceiling,
              a.altitude + (420 * (p.t - a.t)) / MIN,
              b.altitude + (370 * (b.t - p.t)) / MIN,
            ),
          )
      const altitude = Math.round(Math.max(z, p.ground))
      revised.push({ ...p, altitude, horizon: horizon(p, altitude, p.ground) })
    }
    const span = [a, ...revised, b]
    if (span.some((p, i) => p.altitude > 17000 || (i > 0 && !feasible(span[i - 1], p)))) continue
    for (const [offset, v] of revised.entries()) points[lo + 1 + offset] = v
    if (neighbours.length) {
      borrowed += dt
      for (const donor of neighbours) donors.add(donor.date)
    } else modelled += dt
  }
  return { points, borrowed, modelled, donors: [...donors].sort() }
}

function representative(tracks: History[]) {
  // Compare entire paths on the same elapsed-time grid. The medoid preserves
  // a flown sequence of turns and step climbs, even around the date line.
  const paths = tracks.map((h) =>
    Array.from({ length: 19 }, (_, i) => along(h.points, h.start + ((i + 1) / 20) * h.span)),
  )
  const costs = paths.map((path, i) =>
    paths.map((other, j) => {
      if (i === j) return 0
      return (
        path.reduce(
          (s, p, k) => s + distance(p, other[k]) + Math.abs(p.altitude - other[k].altitude) / 50,
          0,
        ) / path.length
      )
    }),
  )
  const average = costs.map((row) => median(row))
  const center = median(average)
  const shapeLimit = center + Math.max(60, 4.45 * mad(average, center))
  const pool = tracks.filter((_, i) => average[i] <= shapeLimit)
  const typical = median(pool.map((h) => h.span))
  const best = pool
    .map((h) => {
      const i = tracks.indexOf(h)
      const score = average[i] + Math.abs(h.span - typical) / MIN + (h.gapMS / h.span) * 180
      return { h, score }
    })
    .sort((a, b) => a.score - b.score || b.h.start - a.h.start)[0].h
  return { best, pool, typical }
}

/** Robust circular local departure time. Use the tightest observed cluster
 * around midnight instead of treating 00:01 and 23:59 as twelve hours apart. */
export function typicalMinute(tracks: Pick<History, 'start' | 'from'>[]) {
  const xs = tracks.map((h) =>
    mod(Math.round(h.start / MIN) + offsetAt(h.start, h.from.zone), 1440),
  )
  const delta = (m: number, x: number) => mod(x - m + 720, 1440) - 720
  const score = (m: number) => xs.reduce((s, x) => s + Math.abs(delta(m, x)), 0)
  const middle = [...xs].sort((a, b) => score(a) - score(b))[0]
  return mod(Math.round(middle + median(xs.map((x) => delta(middle, x)))), 1440)
}

/** Descriptive spread of observed departure clocks. This is a property of
 * the sample, not a guarantee of how close the next flight will be. */
export function departureSpread(tracks: Pick<History, 'start' | 'from'>[], minute: number) {
  if (tracks.length < 3) return undefined
  return Math.round(
    median(
      tracks.map(({ start, from }) => {
        const local = Math.round(start / MIN) + offsetAt(start, from.zone)
        return Math.abs(mod(local - minute + 720, 1440) - 720)
      }),
    ),
  )
}

/** Date is the local departure date. Pass the chosen airport pair explicitly.
 * Only measured tracks on that pair can enter an estimate. */
export function flightFromHistory(
  tracks: History[],
  from: Place,
  to: Place,
  date: string,
  label: string,
  priorRejections = 0,
): Leg {
  const matching = tracks.filter((h) => distance(h.from, from) < 1 && distance(h.to, to) < 1)
  if (!matching.length) throw new Error('No reliable complete tracks for this airport pair.')
  const actual = matching.filter((x) => x.date === date).sort((a, b) => a.gapMS - b.gapMS)[0]
  const earlier = matching.filter((x) => x.date < date)
  // Prefer history available before the requested day. For dates before
  // coverage, later examples may be explicitly used as retrospective proxies.
  const candidatesForDate = seasonalPaths(earlier.length ? earlier : matching, date)
  const spans = candidatesForDate.map((h) => h.span),
    lengths = candidatesForDate.map((h) => h.km)
  const d = median(spans),
    km = median(lengths)
  const dLimit = Math.max(15 * MIN, d * 0.16, 4.45 * mad(spans, d))
  const kmLimit = Math.max(100, km * 0.12, 4.45 * mad(lengths, km))
  let pool = candidatesForDate.filter(
    (h) => Math.abs(h.span - d) <= dLimit && Math.abs(h.km - km) <= kmLimit,
  )
  if (pool.some((h) => h.gapMS / h.span < 0.55)) pool = pool.filter((h) => h.gapMS / h.span < 0.55)
  if (!pool.length) pool = candidatesForDate
  const selection = actual
    ? { best: actual, pool: [actual], typical: actual.span }
    : representative(pool)
  const chosen = selection.best,
    used = selection.pool
  const minutes = typicalMinute(used)
  const hhmm =
    String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
  const start = actual ? actual.start : candidates(date, hhmm, from.zone)[0]
  if (!Number.isFinite(start))
    throw new Error(
      'The predicted local departure is skipped by a clock change. Set the time manually.',
    )
  const span = actual ? actual.span : Math.round(selection.typical / MIN) * MIN
  const infill = bridgeHeights(chosen, actual ? earlier : used)
  const points = infill.points.map((p) => ({
    ...p,
    t: start + (span * (p.t - chosen.start)) / chosen.span,
  }))
  const alternatives: NonNullable<Leg['alternatives']> = []
  const dates = new Set([chosen.date])
  // Keep a small sample of the other accepted flight days. Retain all
  // profile knots, including gap flags, without any aircraft identifiers.
  for (const h of [...used].sort((a, b) => b.start - a.start)) {
    if (dates.has(h.date)) continue
    alternatives.push({
      date: h.date,
      archive: h.provider,
      points: bridgeHeights(h, used).points,
    })
    dates.add(h.date)
    if (alternatives.length === 6) break
  }
  const notes: string[] = []
  if (!actual) {
    notes.push(
      earlier.length
        ? 'Estimated from past airborne tracks. Confirm the local times with your ticket.'
        : 'No track for this date. This estimate uses later observations.',
    )
    if (used.length < 3) notes.push('Few comparable flights. Timing and altitude are less certain.')
    else if (scheduleSeason(chosen.date).slice(-1) !== scheduleSeason(date).slice(-1))
      notes.push('The path comes from a different airline scheduling season.')
  } else
    notes.push('Times run from the first to the last airborne position. They exclude gate time.')
  if (chosen.belowTerrain)
    notes.push('Heights below the estimated terrain were raised to ground level.')
  if (chosen.gaps)
    notes.push(
      'Dotted track sections bridge missing observations. Height and position there are estimates.',
    )
  if (chosen.gapMS / chosen.span > 0.5) notes.push('More than half this track is interpolated.')
  if (infill.borrowed)
    notes.push('Comparable flights help estimate missing altitude between observed positions.')
  if (infill.modelled)
    notes.push('A long gap near takeoff or landing uses a modelled climb and descent.')
  return checked({
    from,
    to,
    mode: 'flight',
    label: label || chosen.call,
    source: actual ? 'recorded' : 'forecast',
    points,
    alternatives: alternatives.length ? alternatives : undefined,
    notes,
    evidence: {
      archive: chosen.provider,
      callsign: chosen.call,
      date: chosen.date,
      n: used.length,
      dropped: chosen.dropped,
      rejected:
        priorRejections +
        tracks.length -
        matching.length +
        (actual ? 0 : candidatesForDate.length - used.length),
      gapMinutes: Math.round(((chosen.gapMS / chosen.span) * span) / MIN),
      gapCount: chosen.gaps,
      minMinutes: Math.round(Math.min(...used.map((h) => h.span)) / MIN),
      maxMinutes: Math.round(Math.max(...used.map((h) => h.span)) / MIN),
      medianMinutes: Math.round(selection.typical / MIN),
      observations: used.map((h) => h.date).sort(),
      departureSpread: departureSpread(used, minutes),
      donorDates: infill.donors,
      borrowedMinutes: Math.round((infill.borrowed * span) / chosen.span / MIN),
      modelledMinutes: Math.round((infill.modelled * span) / chosen.span / MIN),
    },
  })
}

export function retimedForecast(leg: Leg): Leg {
  if (leg.source !== 'recorded' && !leg.timing) return leg
  return {
    ...leg,
    source: leg.source === 'recorded' ? 'forecast' : leg.source,
    notes: [
      'The path has been adjusted to your travel times. The flight details show the original historical evidence.',
      ...(leg.notes?.slice(1) ?? []),
    ],
  }
}
