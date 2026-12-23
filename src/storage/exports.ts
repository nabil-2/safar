import type { Journey, Leg, Crossing } from '../travel/types'
import { comparisonPaths } from '../travel/comparison'
import { installed } from '../mobile/platform'
import { journeyGPX } from '../travel/gpx'
import { clock, localDate, zoneLabel } from '../geo/time'
import { displayTime, schedule } from '../astro/schedule'
import { primaryEvent, localNoon, atZone } from '../travel/presentation'
import { names, mainKeys } from '../astro/rules'
import { facing } from '../travel/course'
import { MIN } from '../astro/math'
import { where, firstTime, lastTime } from '../travel/path'
import type { Prefs } from './local'

export type DownloadKind = 'html' | 'json' | 'csv' | 'track' | 'ics' | 'points' | 'gpx'
function cell(x: string | number) {
  if (typeof x === 'number') return String(x)
  const value = /^[\s]*[=@+\-]/.test(x) ? "'" + x : x
  return '"' + value.replaceAll('"', '""') + '"'
}
function csv(rows: (string | number)[][]) {
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
export function eventCSV(j: Journey) {
  return csv([
    [
      'event',
      'display_utc',
      'display_local',
      'zone',
      'time_utc',
      'lat',
      'lon',
      'altitude_m',
      'ground_m',
      'horizon_m',
      'leg',
      'source',
      'basis',
      'direction',
      'interpolated',
      'skipped_offset',
      'overlap',
    ],
    ...j.events.map((e) => [
      names[e.key],
      new Date(e.display).toISOString(),
      localDate(e.display, e.zone) +
        ' ' +
        clock(e.display, e.zone) +
        ' ' +
        zoneLabel(e.display, e.zone),
      e.zone,
      new Date(e.t).toISOString(),
      e.point.lat,
      e.point.lon,
      e.point.altitude,
      e.point.ground,
      e.point.horizon,
      e.leg + 1,
      j.legs[e.leg].source,
      e.basis,
      e.direction,
      e.point.gap ? 1 : 0,
      e.skippedOffset ? 1 : 0,
      e.conflict ? 1 : 0,
    ]),
  ])
}
export function routeCSV(j: Journey) {
  const rows: (string | number)[][] = [
    [
      'time_utc',
      'lat',
      'lon',
      'altitude_m',
      'ground_m',
      'horizon_m',
      'leg',
      'mode',
      'source',
      'gap',
    ],
  ]
  let last = -Infinity
  j.legs.forEach((l, i) => {
    for (const p of l.points) {
      const t = Math.round(p.t)
      if (t <= last) continue
      rows.push([
        new Date(t).toISOString(),
        p.lat,
        p.lon,
        p.altitude,
        p.ground,
        p.horizon,
        i + 1,
        l.mode,
        l.source,
        p.gap ? 1 : 0,
      ])
      last = t
    }
  })
  return csv(rows)
}
/** A separate daily schedule at each sampled position. These rows answer
 * "what are the times here?" independently of the moving-observer roots. */
export async function pointCSV(j: Journey, minutes: number, signal?: AbortSignal) {
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Choose a sampling interval.')
  const rows: (string | number)[][] = [
    [
      'time_utc',
      'local_time',
      'zone',
      'lat',
      'lon',
      'altitude_m',
      'ground_m',
      'horizon_m',
      'leg',
      'source',
      'interpolated',
      'qibla_deg_true',
      'course_deg_true',
      'qibla_turn_deg_right_positive',
      ...mainKeys.flatMap((k) => [k + '_local', k + '_utc', k + '_basis']),
    ],
  ]
  const start = firstTime(j.legs),
    end = lastTime(j.legs)
  const knots = new Set<number>([
    start,
    end,
    ...j.legs.flatMap((l) => [firstTime([l]), lastTime([l])]),
    ...j.events.filter((e) => primaryEvent(e.key)).map((e) => e.t),
  ])
  for (let t = start; t < end; t += minutes * MIN) knots.add(t)
  const times = [...knots].sort((a, b) => a - b)
  for (const [i, t] of times.entries()) {
    if (i && i % 180 === 0) await new Promise((r) => setTimeout(r, 0))
    if (signal?.aborted) throw new Error('Download cancelled.')
    const { point: p, leg, index } = where(j.legs, t)
    const zone = atZone(p, leg)
    const solar = schedule(p, localNoon(p, zone), j.rules)
    const wall = (v: number) => localDate(v, zone) + ' ' + clock(v, zone) + ' ' + zoneLabel(v, zone)
    const { direction: bearing, course, turn } = facing(leg, p)
    rows.push([
      new Date(t).toISOString(),
      wall(t),
      zone,
      p.lat,
      p.lon,
      p.altitude,
      p.ground,
      p.horizon,
      index + 1,
      leg.source,
      p.gap ? 1 : 0,
      bearing == null ? '' : +bearing.toFixed(2),
      course == null ? '' : +course.toFixed(2),
      turn == null ? '' : +turn.toFixed(2),
      ...mainKeys.flatMap((k) => {
        const v = displayTime(solar, k, j.rules)
        return [
          v == null ? '' : wall(v),
          v == null ? '' : new Date(v).toISOString(),
          solar[k].basis,
        ]
      }),
    ])
  }
  return csv(rows)
}

const escapeText = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/[;,]/g, (t) => '\\' + t)
    .replace(/\r\n|\n|\r/g, '\\n')
const calDate = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
function fold(line: string) {
  const encoder = new TextEncoder()
  let out = '',
    length = 0
  for (const char of line) {
    const n = encoder.encode(char).length
    if (length + n > 75) {
      out += '\r\n '
      length = 1
    }
    out += char
    length += n
  }
  return out
}
export function calendar(j: Journey, now = Date.now()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Safar//Journey//EN',
    'CALSCALE:GREGORIAN',
  ]
  for (const e of j.events.filter((e) => primaryEvent(e.key) && e.direction === 'forward')) {
    const site = where(j.legs, e.t).point
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + j.id + '-' + e.key + '-' + Math.round(e.t) + '@safar',
      'DTSTAMP:' + calDate(now),
      'DTSTART:' + calDate(e.display),
      'DTEND:' + calDate(e.display + MIN),
      'TRANSP:TRANSPARENT',
      'SUMMARY:' + escapeText(names[e.key] + ' · ' + j.name),
      'DESCRIPTION:' +
        escapeText(
          'Estimated travel time · ' +
            Math.round(site.altitude) +
            ' m above sea level · ' +
            j.legs[e.leg].source +
            ' · ' +
            e.basis +
            (site.gap ? ' · interpolated position' : ''),
        ),
      'GEO:' + site.lat.toFixed(5) + ';' + site.lon.toFixed(5),
      'END:VEVENT',
    )
  }
  if (lines.length === 4)
    throw new Error(
      'No forward prayer or sunrise crossings on this trip. Download the travel file for point times.',
    )
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
export async function download(
  j: Journey,
  kind: DownloadKind,
  prefs: Prefs,
  minutes = 15,
  signal?: AbortSignal,
  share = false,
) {
  let body: string,
    type: string,
    ext: string = kind
  if (kind === 'html') {
    const { travelFile } = await import('./travelFile')
    body = await travelFile(j, prefs)
    type = 'text/html'
  } else if (kind === 'ics') {
    body = calendar(j)
    type = 'text/calendar'
  } else if (kind === 'gpx') {
    body = journeyGPX(j)
    type = 'application/gpx+xml'
  } else if (kind === 'json') {
    body = JSON.stringify(j)
    type = 'application/json'
  } else {
    body =
      kind === 'points'
        ? await pointCSV(j, minutes, signal)
        : kind === 'csv'
          ? eventCSV(j)
          : routeCSV(j)
    type = 'text/csv'
    ext = 'csv'
  }
  if (signal?.aborted) return
  return saveFile(
    j.name,
    body,
    type,
    (kind === 'track' ? '-route' : kind === 'points' ? '-points' : '-prayers') + '.' + ext,
    share,
  )
}

export function comparisonCSV(leg: Leg, results: Crossing[][]) {
  const paths = comparisonPaths(leg)
  return csv([
    [
      'flight',
      'callsign',
      'from',
      'to',
      'recorded_date',
      'archive',
      'plan',
      'departure_utc',
      'arrival_utc',
      'event',
      'display_utc',
      'time_utc',
      'lat',
      'lon',
      'altitude_m',
      'ground_m',
      'horizon_m',
      'basis',
      'direction',
      'interpolated',
      'skipped_offset',
      'overlap',
    ],
    ...paths.flatMap(({ date, archive }, i) => {
      const identity = [
        leg.label ?? '',
        leg.evidence!.callsign,
        leg.from.code ?? '',
        leg.to.code ?? '',
        date,
        archive,
        i === 0 ? 1 : 0,
        new Date(firstTime([leg])).toISOString(),
        new Date(lastTime([leg])).toISOString(),
      ]
      if (!results[i].length) return [[...identity, 'No crossing', ...Array(12).fill('')]]
      return results[i].map((e) => [
        ...identity,
        names[e.key],
        new Date(e.display).toISOString(),
        new Date(e.t).toISOString(),
        e.point.lat,
        e.point.lon,
        e.point.altitude,
        e.point.ground,
        e.point.horizon,
        e.basis,
        e.direction,
        e.point.gap ? 1 : 0,
        e.skippedOffset ? 1 : 0,
        e.conflict ? 1 : 0,
      ])
    }),
  ])
}

export async function saveFile(
  name: string,
  body: string,
  type: string,
  suffix: string,
  share = false,
) {
  const stem = name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  const filename = (Array.from(stem).slice(0, 56).join('') || 'Safar') + suffix
  if (installed)
    return (await import('../mobile/documents')).exportFile(filename, body, type, share)
  const link = document.createElement('a')
  link.download = filename
  const obj = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }))
  link.href = obj
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(obj), 60000)
  return 'Download requested. Check your files before leaving.'
}
