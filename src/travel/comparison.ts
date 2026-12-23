import { HOUR } from '../astro/math'
import { mainKeys, names, type Rules, type PrayerKey } from '../astro/rules'
import { isEstimate } from '../astro/schedule'
import {
  clock,
  dateLabel,
  dayDifference,
  duration,
  localDate,
  offsetAt,
  zoneLabel,
} from '../geo/time'
import { crossingTimes } from './events'
import { endOf, retime, startOf } from './path'
import { primaryEvent } from './presentation'
import type { Crossing, Leg } from './types'

/** Change only the track shape, height and elapsed-time profile. A delay or
 * different arrival clock is a separate experiment under Adjust times. */
export function comparisonPaths(leg: Leg) {
  const { alternatives, evidence, ...base } = leg
  if (!evidence || !alternatives?.length) return []
  const start = startOf(leg),
    end = endOf(leg)
  return [
    { leg: base, date: evidence.date, archive: evidence.archive },
    ...alternatives.map(({ date, archive, points }) => ({
      date,
      archive,
      leg: retime({ ...base, points, km: undefined }, start, end),
    })),
  ]
}

export function pathCrossings(leg: Leg, rules: Rules) {
  return crossingTimes([leg], rules).filter((e) => primaryEvent(e.key))
}

export type ComparisonRow = {
  key: PrayerKey
  label: string
  hits: Crossing[][]
  count: number
  first: number
  range?: [number, number]
  issue?: string
}

/** Compare forward starts, also including sunrise. A crossing outside the
 * planned span is missing, never a zero. Do not mix repeated occurrences
 * of an event or compare distant times from different solar cycles. */
export function crossingRanges(paths: Crossing[][]) {
  const rows: ComparisonRow[] = []
  for (const key of mainKeys) {
    const hits = paths.map((events) =>
      events.filter((e) => e.key === key && e.direction === 'forward'),
    )
    const count = hits.filter((events) => events.length).length
    if (!count) continue
    const values = hits.flat()
    const first = Math.min(...values.map((e) => e.t))
    const last = Math.max(...values.map((e) => e.t))
    const times = values.map((e) => e.display)
    const issue = hits.some((events) => events.length > 1)
      ? 'Repeated crossing'
      : last - first > 3 * HOUR
        ? 'Widely separated'
        : undefined
    rows.push({
      key,
      label: names[key],
      hits,
      first,
      count,
      issue,
      range: issue ? undefined : [Math.min(...times), Math.max(...times)],
    })
  }
  return rows.sort((a, b) => a.first - b.first)
}

export function comparisonDisplay(leg: Leg, paths: Crossing[][], twelve: boolean, selected = 0) {
  const start = startOf(leg),
    end = endOf(leg)
  const origin = leg.from.zone
  // Use UTC throughout a clock transition so that a chronological interval
  // cannot appear reversed or be mistaken for an hour longer than it is.
  const zone = offsetAt(start, origin) === offsetAt(end, origin) ? origin : 'UTC'
  const date = localDate(start, zone)
  const stamp = (time: number) => {
    const change = dayDifference(date, localDate(time, zone))
    return clock(time, zone, twelve) + (change ? (change > 0 ? ' +' : ' ') + change + 'd' : '')
  }
  const header =
    dateLabel(start, zone, true) +
    ' · ' +
    stamp(start) +
    ' – ' +
    clock(end, zone, twelve) +
    (localDate(end, zone) !== date ? ' ' + dateLabel(end, zone) : '') +
    ' · ' +
    zoneLabel(start, zone)
  const marked = (e: Crossing) =>
    isEstimate(e.basis) || e.point.gap || e.conflict || e.skippedOffset
  const unusual = paths.filter((path) => path.some((e) => e.direction !== 'forward')).length
  const ranges = crossingRanges(paths)
  const rows = ranges.map(({ key, label, hits, count, range, issue }) => {
    const span = range && range[1] - range[0]
    const observed = range ? stamp(range[0]) + (span ? ' – ' + stamp(range[1]) : '') : issue!
    const flags = hits.flat().some(marked)
    const sample =
      count + ' of ' + paths.length + ' paths' + (span ? ' · ' + duration(span) + ' apart' : '')
    const value =
      hits[selected]?.map((e) => stamp(e.display) + (marked(e) ? ' *' : '')).join(', ') || '—'
    return { key, label, value, range: observed + (flags ? ' *' : ''), sample, flags }
  })
  const note = [
    rows.some((row) => row.flags)
      ? '* Includes high-latitude estimates, interpolated positions or timing warnings.'
      : '',
    unusual
      ? 'Reverse crossings or rule changes on ' +
        unusual +
        (unusual === 1 ? ' path' : ' paths') +
        ' are excluded.'
      : '',
    'Only events during this flight are included. A later departure, rerouting or weather can put the actual time outside these results.',
  ]
    .filter(Boolean)
    .join(' ')
  return { header, rows, note }
}
