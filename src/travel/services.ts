import { DAY, MIN, mod, clamp } from '../astro/math'
import { candidates, localDate, offsetAt } from '../geo/time'
import { binary } from '../geo/terrain'
import type { Directory } from '../geo/places'
import { asCallsign, asTicket, optionsForFlight, type Archive, type FlightQuery } from './archive'
import { departureSpread, median, scheduleSeason, typicalMinute } from './forecast'
import { greatCircleFlight, retime, startOf } from './path'
import type { FlightTiming, Leg, Place } from './types'

export type Service = [string, string, string, number]
export type Timetable = [string, string, string, number[]]
export interface AirTime {
  start: number
  date: string
  minutes: number
  from: Place
}
export interface Projection {
  from: Place
  to: Place
  timing: FlightTiming
}
const epoch = Date.UTC(2024, 0, 1)
const valid = (s: string) => /^[A-Z]{3}[0-9][A-Z0-9]{0,4}$/.test(s)
const parse = <T>(d: Uint8Array) => JSON.parse(new TextDecoder().decode(d)) as T
/** Mirrors tools/schedules.py. One number loads one compressed bucket. */
export function bucket(call: string) {
  let n = 0
  for (const char of call) n = (n * 31 + char.charCodeAt(0)) % 512
  return n
}

let catalogue: Promise<Uint8Array> | undefined
export function serviceCatalogue() {
  if (!catalogue)
    catalogue = binary('./data/services.bin').catch((error) => {
      catalogue = undefined
      throw error
    })
  return catalogue
}
export function lookupService(hints: Uint8Array, query: string, partial = false, limit = 8) {
  const key = asCallsign(query)
  if (key.length < 3) return []
  const rows = hints.length >> 4
  const decoder = new TextDecoder()
  const str = (i: number, n: number) => decoder.decode(hints.subarray(i, i + n)).replace(/\0+$/, '')
  const call = (i: number) => str(i * 16, 8)
  let lo = 0,
    hi = rows
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (call(mid) < key) lo = mid + 1
    else hi = mid
  }
  const matches: Service[] = []
  const peak = new Map<string, number>()
  while (lo < rows && (partial ? call(lo).startsWith(key) : call(lo) === key)) {
    const offset = lo * 16
    const number = call(lo)
    if (partial && matches.length >= limit && !peak.has(number)) break
    const count = hints[offset + 14] * 256 + hints[offset + 15]
    peak.set(number, Math.max(peak.get(number) ?? 0, count))
    matches.push([number, str(offset + 8, 3), str(offset + 11, 3), count])
    lo++
  }
  // Keep the independent route catalogue (zero count) and substantial
  // alternate sectors. A few diversions or reversed callsigns shouldn't
  // corroborate a forecast. The dated observations remain searchable.
  return matches
    .filter(([call, , , n]) => !n || n >= 10 || n * 100 >= peak.get(call)!)
    .sort((a, b) => b[3] - a[3])
    .slice(0, limit)
}

const localMinute = (v: AirTime) =>
  mod(Math.round(v.start / MIN) + offsetAt(v.start, v.from.zone), 1440)
const clockDistance = (a: number, b: number) => Math.abs(mod(a - b + 720, 1440) - 720)
const dayOf = (date: string) => Date.parse(date + 'T12:00Z') / DAY
const seasonalDistance = (a: number, b: number) => Math.abs(mod(a - b + 182.625, 365.25) - 182.625)
const robustLimit = (delta: number[], floor: number) => Math.max(floor, 4.45 * median(delta))

/** Predict one numbered service on an ordered pair. Dates are compared in
 * departure local time. Each sample represents an aircraft observation,
 * not a proposed schedule. Do not mix opposite directions or codeshares. */
export function inferTiming(call: string, date: string, rows: AirTime[]): FlightTiming[] {
  const prior = rows.filter((v) => v.date < date)
  const exact = rows.filter((v) => v.date === date)
  const express = (
    kind: FlightTiming['kind'],
    subset: AirTime[],
    departure: number,
    excluded = 0,
  ): FlightTiming => {
    const spans = subset.map((v) => v.minutes)
    return {
      call,
      kind,
      firstDate: subset[0].date,
      lastDate: subset.at(-1)!.date,
      n: subset.length,
      excluded,
      departure,
      durationMinutes: Math.round(median(spans)),
      minMinutes: Math.min(...spans),
      maxMinutes: Math.max(...spans),
    }
  }
  if (exact.length) return exact.map((v) => express('dated', [v], v.start))
  const candidatesForDay = prior.length ? prior : rows
  if (!candidatesForDay.length) return []
  const target = dayOf(date),
    latest = dayOf(candidatesForDay.at(-1)!.date)
  const season = scheduleSeason(date)
  const sameSchedule = season === scheduleSeason(candidatesForDay.at(-1)!.date)
  const seasonal = sameSchedule
    ? []
    : candidatesForDay.filter(
        (v) =>
          latest - dayOf(v.date) < 540 &&
          seasonalDistance(dayOf(v.date), target) <= 28 &&
          scheduleSeason(v.date).slice(-1) === season.slice(-1),
      )
  const useSeason = prior.length > 0 && seasonal.length >= 4
  let cohort = useSeason
    ? seasonal
    : candidatesForDay.filter((v) =>
        prior.length ? latest - dayOf(v.date) <= 42 : dayOf(v.date) - dayOf(rows[0].date) <= 42,
      )
  if (sameSchedule && prior.length) {
    const current = cohort.filter((v) => scheduleSeason(v.date) === season)
    if (current.length >= 4) cohort = current
  }
  const weekdays = cohort.filter((v) => (dayOf(v.date) - target) % 7 === 0)
  if (weekdays.length >= 5) cohort = weekdays
  // Trimming in circular local time retains departures around 00:00.
  const typical = typicalMinute(cohort),
    span = median(cohort.map((v) => v.minutes))
  const dt = cohort.map((v) => clockDistance(localMinute(v), typical))
  const ds = cohort.map((v) => Math.abs(v.minutes - span))
  const near = robustLimit(dt, 45),
    length = robustLimit(ds, Math.max(15, span * 0.15))
  const kept = cohort.filter((_, i) => dt[i] <= near && ds[i] <= length)
  if (!kept.length) return []
  const minute = typicalMinute(kept)
  const hhmm =
    String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
  const departure = candidates(date, hhmm, kept[0].from.zone)[0]
  if (departure == null) return []
  const kind = prior.length ? (useSeason ? 'seasonal' : 'recent') : 'earlier-coverage'
  return [
    {
      ...express(kind, kept, departure, cohort.length - kept.length),
      departureSpread: departureSpread(kept, minute),
    },
  ]
}

export function decodeTimings(from: Place, deltas: number[]) {
  const rows: AirTime[] = []
  let start = epoch
  for (let i = 0; i < deltas.length; i += 2) {
    start += deltas[i] * MIN
    rows.push({ start, minutes: deltas[i + 1], from, date: localDate(start, from.zone) })
  }
  return rows
}

export function projectTimetable(
  call: string,
  date: string,
  bytes: Uint8Array,
  dir: Directory,
): Projection[] {
  const results: Projection[] = []
  for (const [code, a, b, deltas] of parse<Timetable[]>(bytes)) {
    if (code !== call) continue
    const from = dir.airport(a),
      to = dir.airport(b)
    if (!from || !to) continue
    const rows = decodeTimings(from, deltas)
    const estimates = inferTiming(call, date, rows)
    for (const timing of estimates) results.push({ from, to, timing })
  }
  return results.sort(
    (a, b) =>
      Number(b.timing.kind === 'dated') - Number(a.timing.kind === 'dated') ||
      b.timing.lastDate.localeCompare(a.timing.lastDate) ||
      b.timing.n - a.timing.n,
  )
}
export async function flightTimings(q: FlightQuery, dir: Directory) {
  const call = asCallsign(q.number)
  if (!valid(call)) return []
  const bytes = await binary('./data/times/' + bucket(call) + '.bin')
  return projectTimetable(call, q.date, bytes, dir)
}

const key = (p: { from: Place; to: Place }) => p.from.code + '-' + p.to.code

/** When only a timing observation exists, a complete, similar service is
 * often a better description of the airways than a great circle. Never
 * silently transfer the other service's departure clock or flight number. */
export async function similarPaths(
  archive: Archive,
  dir: Directory,
  q: FlightQuery,
  legs: Leg[],
  timings: Projection[],
  signal?: AbortSignal,
) {
  const found: Leg[] = []
  const used = new Set(legs.map(key))
  const call = asCallsign(q.number)
  let queries = 0
  for (const entry of timings) {
    const { from, to, timing } = entry
    if (used.has(key(entry)) || timing.call !== call || (timing.kind !== 'dated' && timing.n < 2))
      continue
    if (signal?.aborted || queries >= 2) break
    used.add(key(entry))
    queries++
    const pair = { from, to, date: q.date, number: '', preferAirline: call.slice(0, 3) }
    const records = await archive.search(pair, dir).catch(() => [])
    if (signal?.aborted || !records.length) continue
    const paths = optionsForFlight(pair, records).filter(
      (leg) =>
        leg.evidence &&
        leg.evidence.date < q.date &&
        Math.abs(leg.evidence.medianMinutes - timing.durationMinutes) <
          Math.max(14, 0.22 * timing.durationMinutes),
    )
    const score = (l: Leg) => {
      const e = l.evidence!
      return (
        (e.callsign.slice(0, 3) === call.slice(0, 3) ? 0 : 20) +
        (60 * e.gapMinutes) / e.medianMinutes +
        Math.abs(e.medianMinutes - timing.durationMinutes) / 3 +
        10 / e.n
      )
    }
    const path = paths.sort((a, b) => score(a) - score(b))[0]
    if (!path) continue
    found.push({
      ...path,
      label: asTicket(call),
      notes: [
        'The path and heights use ' +
          path.evidence!.callsign +
          ' on the same airport pair. Timing uses ' +
          call +
          '.',
        ...(path.notes?.slice(1) ?? []),
      ],
      evidence: { ...path.evidence!, proxy: true },
    })
  }
  return found
}
/** Keep path and timing evidence separate. A historical pair of runway
 * observations alone must never be shown as an observed trajectory. */
export function withFlightTimings(q: FlightQuery, legs: Leg[], timings: Projection[]): Leg[] {
  if (!timings.length || !q.number) return legs
  const result: Leg[] = []
  const matched = new Set<string>()
  const call = asCallsign(q.number)
  for (const { from, to, timing } of timings) {
    if (call !== timing.call) continue
    const id = key({ from, to })
    const path = legs.find((l) => key(l) === id)
    const observed = timing.kind === 'dated'
    if (path?.source === 'recorded') continue
    // Do not surface a long-discontinued sector on the strength of a single
    // old observation. An exact date always takes precedence.
    if (!observed && !path && timing.n < 2 && timings.length > 1) continue
    if (path && !observed && path.evidence && !path.evidence.proxy) {
      const latest = path.evidence.observations.at(-1)!
      const age = dayOf(q.date) - dayOf(latest)
      if (
        age >= 0 &&
        path.evidence.n >= 3 &&
        (age <= 45 || (timing.kind !== 'seasonal' && timing.lastDate <= latest))
      )
        continue
      if (age >= 0 && timing.kind === 'earlier-coverage') continue
    }
    const start = timing.departure,
      span = timing.durationMinutes * MIN
    const estimate = path
      ? retime(path, start, start + span)
      : greatCircleFlight(
          from,
          to,
          start,
          start + span,
          Math.max(
            Math.max(from.ground, to.ground) + 1800,
            clamp(2800 + timing.durationMinutes * 95, 4200, 10973),
          ),
          asTicket(call),
        )
    const notes = [...(estimate.notes ?? [])].filter(
      (note) => !note.startsWith('Estimated from past airborne tracks.'),
    )
    if (observed)
      notes.unshift('Observed endpoint times for this date. The path between them is an estimate.')
    else if (timing.kind === 'earlier-coverage')
      notes.unshift(
        'This date precedes the timing records. Later examples supply the estimated times.',
      )
    else
      notes.unshift(
        'Airborne times estimated from earlier flights. Confirm the local dates and times with your ticket.',
      )
    if (!observed && timing.n < 3)
      notes.push('Few timing samples. Departure and duration are less certain.')
    result.push({ ...estimate, timing, notes })
    matched.add(id)
  }
  return [...result, ...legs.filter((l) => !matched.has(key(l)))].sort((a, b) => {
    const rank = (l: Leg) =>
      l.source === 'recorded'
        ? 3
        : l.timing?.kind === 'dated'
          ? 2
          : l.evidence
            ? l.evidence.proxy
              ? 0.5
              : 1
            : 0
    return (
      rank(b) - rank(a) ||
      (b.evidence?.n ?? b.timing?.n ?? 0) - (a.evidence?.n ?? a.timing?.n ?? 0) ||
      startOf(a) - startOf(b)
    )
  })
}
