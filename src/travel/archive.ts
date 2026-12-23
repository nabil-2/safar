import codes from '../data/airlines.json'
import { DAY, HOUR, SECOND } from '../astro/math'
import { distance } from '../geo/geometry'
import type { Directory } from '../geo/places'
import { binary, timeout } from '../geo/terrain'
import { localDate } from '../geo/time'
import {
  cleanTrack,
  flightFromHistory,
  type History,
  type Observation,
  type ObservationSet,
} from './forecast'
import type { Leg, Place } from './types'

const operators: Record<string, string[]> = codes
export type IndexRow = [string, string, string, number, number]
export type ArchiveLoader = (id: string) => Promise<Uint8Array>
export interface FlightQuery {
  number: string
  date: string
  from?: Place
  to?: Place
}

const loadAsset = (id: string) => binary('./data/flights/' + id + '.bin')
const root = 'https://adsb.aero/api/v1/'
const reverse = new Map(Object.entries(operators).map(([key, v]) => [v[0], key]))
const deZero = (v: string) => v.replace(/^0+(?=\d)/, '')
const normalized = (s: string) => s.toUpperCase().replace(/[-\s]/g, '').trim()
export function asCallsign(number: string) {
  const clean = normalized(number)
  if (/^[A-Z]{3}\d/.test(clean)) return clean.slice(0, 3) + deZero(clean.slice(3))
  const airline = operators[clean.slice(0, 2)]
  if (!airline || !/^[A-Z0-9]{2}\d[A-Z0-9]{0,4}$/.test(clean)) return clean
  return airline[0] + deZero(clean.slice(2))
}
export function asTicket(call: string) {
  const prefix = reverse.get(call.slice(0, 3))
  return prefix ? prefix + call.slice(3) : call
}
export function airlineName(call: string) {
  const code = reverse.get(call.slice(0, 3))
  return code ? operators[code]?.[1] : undefined
}

export function decode(row: IndexRow, deltas: number[], dir: Directory): ObservationSet | null {
  const [call, a, b, epoch] = row
  const from = dir.airport(a),
    to = dir.airport(b)
  if (!from || !to || !deltas?.length || deltas.length % 4 !== 0) return null
  let t = epoch,
    y = 0,
    x = 0,
    z = 0
  const samples: Observation[] = []
  for (let i = 0; i < deltas.length; i += 4) {
    t += Math.abs(deltas[i])
    y += deltas[i + 1]
    x += deltas[i + 2]
    z += deltas[i + 3]
    samples.push({ lat: y / 1000, lon: x / 1000, t: t * SECOND, altitude: z, gap: deltas[i] < 0 })
  }
  return { call, from, to, samples, provider: 'adsb.lol' }
}

const decodeJson = <T>(data: Uint8Array) => JSON.parse(new TextDecoder().decode(data)) as T
export class Archive {
  constructor(
    public index: IndexRow[],
    private load: ArchiveLoader = loadAsset,
  ) {}
  suggestions(query: string, limit = 6) {
    const value = normalized(query)
    if (value.length < 2) return []
    const prefix = operators[value]?.[0] || asCallsign(value)
    const result: IndexRow[] = []
    for (const row of this.index) {
      if (!row[0].startsWith(prefix)) continue
      if (result.some((v) => v[0] === row[0] && v[1] === row[1] && v[2] === row[2])) continue
      result.push(row)
      if (result.length >= limit) break
    }
    return result
  }

  async search(q: FlightQuery, dir: Directory): Promise<ObservationSet[]> {
    const call = q.number && asCallsign(q.number)
    if (!call && !(q.from?.code && q.to?.code)) return []
    const hits: number[] = []
    const compact = call ? call.slice(0, 3) : ''
    for (let i = 0; i < this.index.length; i++) {
      const row = this.index[i]
      if (call && (row[0].slice(0, 3) !== compact || asCallsign(row[0]) !== call)) continue
      if (q.from?.code && row[1] !== q.from.code) continue
      if (q.to?.code && row[2] !== q.to.code) continue
      hits.push(i)
    }
    const near = Date.parse(q.date + 'T12:00Z') / SECOND
    hits.sort((a, b) => Math.abs(this.index[a][3] - near) - Math.abs(this.index[b][3] - near))
    // Fetch distinct 512-record shards once. A pair with hundreds of
    // services needs only a bounded sample for a forecast.
    const buckets = new Map<number, number[]>()
    for (const i of hits.slice(0, call ? 32 : 16)) {
      const bucket = i >> 9
      if (!buckets.has(bucket)) buckets.set(bucket, [])
      buckets.get(bucket)!.push(i)
    }
    let unavailable = 0
    const records = await Promise.all(
      [...buckets.entries()].map(async ([id, rows]) => {
        try {
          const data = decodeJson<number[][]>(await this.load(String(id)))
          return rows.map((i) => decode(this.index[i], data[i % 512], dir)).filter((x) => x != null)
        } catch {
          unavailable++
          return []
        }
      }),
    )
    if (buckets.size && unavailable === buckets.size)
      throw new Error(
        'These tracks are not on this device. Reconnect or enter the airports and times.',
      )
    return records.flat()
  }
}

let bundled: Promise<Archive> | undefined
export function getArchive() {
  if (!bundled)
    bundled = loadAsset('index')
      .then((data) => new Archive(decodeJson<IndexRow[]>(data)))
      .catch((error) => {
        bundled = undefined
        throw error
      })
  return bundled
}

type StepSeries = number[][][] | null
export interface AircraftData {
  callsign: string | null
  start_airport_ident: string | null
  end_airport_ident: string | null
  timestamps: number[][] | null
  path: { coordinates: number[][][] } | null
  alt_correction_ft?: StepSeries
  path_agl_ft?: StepSeries
}

/** QNH corrections and AGL measurements are step series scoped to each
 * coverage segment. Never carry the last correction over an oceanic gap. */
function stepValues(data: number[][] | undefined) {
  let i = 0,
    value: number | undefined
  return (time: number) => {
    while (data && i < data.length && data[i][0] <= time) {
      value = data[i][1]
      i++
    }
    return Number.isFinite(value) ? value : undefined
  }
}

export function fromRemote(data: AircraftData, dir: Directory): ObservationSet | null {
  if (!data.path?.coordinates || !data.timestamps || !data.callsign) return null
  const samples: Observation[] = []
  for (const [i, segment] of data.path.coordinates.entries()) {
    const pressure = stepValues(data.alt_correction_ft?.[i])
    const above = stepValues(data.path_agl_ft?.[i])
    for (const [j, point] of segment.entries()) {
      const [lon, lat, ft] = point
      const time = data.timestamps[i]?.[j]
      if (!Number.isFinite(time)) continue
      const altitude = Number.isFinite(ft) ? (ft + (pressure(time) ?? 0)) * 0.3048 : null
      const agl = above(time)
      const ground = agl != null && altitude != null ? altitude - agl * 0.3048 : undefined
      samples.push({ lon, lat, t: time * SECOND, altitude, ground, gap: i > 0 && j === 0 })
    }
  }
  if (samples.length < 3) return null
  const from = dir.airport(data.start_airport_ident) ?? dir.nearestAirport(samples[0])
  const to = dir.airport(data.end_airport_ident) ?? dir.nearestAirport(samples.at(-1)!)
  if (!from || !to) return null
  return { call: normalized(data.callsign), provider: 'adsb.aero', samples, from, to }
}

export interface Range {
  first_date: string
  last_date: string
}
let range: Range | undefined
export async function archiveRange(signal?: AbortSignal): Promise<Range> {
  if (range) return range
  const response = await fetch(root + 'data-range', { signal: timeout(8000, signal) })
  if (!response.ok) throw new Error('Could not check the online archive dates.')
  const r = (await response.json()) as Range
  if (!r.first_date || !r.last_date) throw new Error('Archive dates unavailable.')
  range = r
  return r
}

function pairFilter(point: Place, mode: 'start' | 'end') {
  return {
    endpoint_within: {
      mode,
      geometry: { type: 'Circle', coordinates: [point.lon, point.lat], radius: 10000 },
    },
  }
}

/** The remote service indexes prefixes. Exclude every valid continuation
 * before pagination so a query for UAE2 isn't crowded out by UAE20, UAE2X
 * and longer callsigns. Validate exact matches again after decoding. */
export function callsignFilter(call: string) {
  const match = { callsign_prefix: call }
  if (call.length >= 8) return match
  const rest = Array.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', (s) => ({
    callsign_prefix: call + s,
  }))
  return { and: [match, { not: { or: rest } }] }
}
export async function onlineSearch(q: FlightQuery, dir: Directory, signal?: AbortSignal) {
  const coverage = await archiveRange(signal)
  const date = Date.parse(q.date + 'T00:00Z')
  const last = Date.parse(coverage.last_date + 'T00:00Z')
  if (q.date < coverage.first_date)
    throw new Error('The online archive begins on ' + coverage.first_date + '.')
  const call = asCallsign(q.number)
  if (!call && !(q.from && q.to)) throw new Error('Enter a flight number or both airports.')
  if (call && !/^[A-Z]{3}[A-Z0-9]{1,5}$/.test(call))
    throw new Error('Try the three-letter operating callsign or search by both airports.')
  const match = call
    ? callsignFilter(call)
    : { and: [pairFilter(q.from!, 'start'), pairFilter(q.to!, 'end')] }
  const options = {
    match,
    window_days: 7,
    end_date: new Date(Math.min(last + DAY, date + DAY + 14 * HOUR)).toISOString(),
    limit: call ? 32 : 24,
    include_path: true,
  }
  const response = await fetch(root + 'query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
    signal: timeout(27000, signal),
  })
  if (!response.ok)
    throw new Error(
      'Flight archive unavailable (' +
        response.status +
        '). Try the downloaded index or enter times.',
    )
  const result = (await response.json()) as { flights: AircraftData[] }
  const observations: ObservationSet[] = []
  for (const d of result.flights) {
    if (call && (!d.callsign || asCallsign(d.callsign) !== call)) continue
    const track = fromRemote(d, dir)
    if (
      track &&
      (!q.from || distance(q.from, track.from) < 1) &&
      (!q.to || distance(q.to, track.to) < 1)
    )
      observations.push(track)
  }
  return { observations, coverage }
}

export function optionsForFlight(q: FlightQuery, sets: ObservationSet[]): Leg[] {
  const byPair = new Map<string, History[]>()
  const rejected = new Map<string, number>()
  for (const input of sets) {
    const id = (input.from.icao || input.from.code) + '-' + (input.to.icao || input.to.code)
    const h = cleanTrack(input)
    if (!h) {
      rejected.set(id, (rejected.get(id) ?? 0) + 1)
      continue
    }
    const group = byPair.get(id) ?? []
    // An online return and a compact track can refer to the same observation.
    if (group.some((v) => v.call === h.call && Math.abs(v.start - h.start) < 60 * SECOND)) continue
    group.push(h)
    byPair.set(id, group)
  }
  const options: Leg[] = []
  for (const [id, tracks] of byPair) {
    const { from, to } = tracks[0]
    const observed = tracks.filter((h) => localDate(h.start, h.from.zone) === q.date)
    const label = normalized(q.number) || from.code + '–' + to.code
    if (observed.length) {
      for (const actual of observed) {
        options.push(
          flightFromHistory(
            [actual],
            from,
            to,
            q.date,
            normalized(q.number) || actual.call,
            rejected.get(id),
          ),
        )
      }
    } else options.push(flightFromHistory(tracks, from, to, q.date, label, rejected.get(id)))
  }
  return options.sort(
    (a, b) =>
      Number(b.source === 'recorded') - Number(a.source === 'recorded') ||
      b.evidence!.n - a.evidence!.n ||
      a.points[0].t - b.points[0].t,
  )
}
