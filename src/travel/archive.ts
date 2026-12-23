import codes from '../data/airlines.json'
import { DAY, HOUR, SECOND } from '../astro/math'
import { distance } from '../geo/geometry'
import type { Directory } from '../geo/places'
import { binary, timeout } from '../geo/terrain'
import { candidates, localDate, shiftDate } from '../geo/time'
import {
  cleanTrack,
  flightFromHistory,
  scheduleSeason,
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
  /** Rank matching operators first in a pair search. Never used as an identity. */
  preferAirline?: string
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
/** Fixed-width, big-endian records produced by tools/archive.py. Keep the
 * entire index compact, decoding only the rows selected by the search. */
const width = 22
export class TrackIndex {
  readonly length: number
  private view: DataView
  private text = new TextDecoder()
  constructor(private data: Uint8Array) {
    if (this.text.decode(data.subarray(0, 4)) !== 'SFR1' || (data.length - 4) % width !== 0)
      throw new Error('Unrecognized track index. Reload the offline data.')
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    this.length = (data.length - 4) / width
  }
  private read(offset: number, n: number) {
    return this.text.decode(this.data.subarray(offset, offset + n))
  }
  private call(i: number) {
    return this.read(4 + i * width, 8).replace(/\0+$/, '')
  }
  time(i: number) {
    return this.view.getUint32(4 + i * width + 14)
  }
  row(i: number): IndexRow {
    const j = 4 + i * width
    return [
      this.call(i),
      this.read(j + 8, 3),
      this.read(j + 11, 3),
      this.time(i),
      this.view.getUint32(j + 18),
    ]
  }
  *find(prefix: string, from?: string, to?: string) {
    const ports = (from ?? '') + (to ?? '')
    if ((from && from.length !== 3) || (to && to.length !== 3) || prefix.length > 8) return
    let a = 0,
      b = this.length
    if (prefix)
      while (a < b) {
        const mid = (a + b) >>> 1
        if (this.call(mid) < prefix) a = mid + 1
        else b = mid
      }
    const match = (offset: number, s: string) => {
      for (let j = 0; j < s.length; j++) if (this.data[offset + j] !== s.charCodeAt(j)) return false
      return true
    }
    for (let i = a; i < this.length; i++) {
      const offset = 4 + i * width
      if (prefix && !match(offset, prefix)) break
      if (!ports || match(offset + (from ? 8 : 11), ports)) yield i
    }
  }
}

export class Archive {
  private readonly cutoff: number
  private readonly winter: TrackIndex
  private readonly summer?: TrackIndex
  constructor(
    index: Uint8Array,
    private load: ArchiveLoader = loadAsset,
    july?: Uint8Array,
  ) {
    this.winter = new TrackIndex(index)
    this.cutoff = this.winter.length
    if (july) this.summer = new TrackIndex(july)
  }
  private *indices(prefix: string, from?: string, to?: string) {
    yield* this.winter.find(prefix, from, to)
    if (this.summer) for (const j of this.summer.find(prefix, from, to)) yield j + this.cutoff
  }
  private row(i: number) {
    return i >= this.cutoff ? this.summer!.row(i - this.cutoff) : this.winter.row(i)
  }
  private time(i: number) {
    return i >= this.cutoff ? this.summer!.time(i - this.cutoff) : this.winter.time(i)
  }
  private offset(i: number) {
    return i >= this.cutoff ? i - this.cutoff : i
  }
  suggestions(query: string, limit = 6) {
    const value = normalized(query)
    if (value.length < 2) return []
    const prefix = operators[value]?.[0] || asCallsign(value)
    const result: IndexRow[] = []
    for (const i of this.indices(prefix)) {
      const row = this.row(i)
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
    for (const i of this.indices(compact, q.from?.code, q.to?.code)) {
      if (call && asCallsign(this.row(i)[0]) !== call) continue
      hits.push(i)
    }
    const near =
      (q.from
        ? (candidates(q.date, '12:00', q.from.zone)[0] ?? Date.parse(q.date + 'T12:00Z'))
        : Date.parse(q.date + 'T12:00Z')) / SECOND
    const season = scheduleSeason(q.date).slice(-1)
    const distanceToDate = (i: number) => {
      const delta = near - this.time(i)
      if (Math.abs(delta) < (2 * DAY) / SECOND) return Math.abs(delta)
      const mismatch = (i >= this.cutoff ? 'S' : 'W') !== season
      return Math.abs(delta) + (((delta < 0 ? 730 : 0) + (mismatch ? 365 : 0)) * DAY) / SECOND
    }
    const preferred = new Set(
      !call && q.preferAirline
        ? hits.filter((i) => this.row(i)[0].slice(0, 3) === q.preferAirline)
        : [],
    )
    const byOperator = (a: number, b: number) => Number(preferred.has(b)) - Number(preferred.has(a))
    hits.sort((a, b) => byOperator(a, b) || distanceToDate(a) - distanceToDate(b))
    // Fetch distinct 512-record shards once. A pair with hundreds of
    // services needs only a bounded sample for a forecast.
    const buckets = new Map<string, number[]>()
    let selected = hits.slice(0, 32)
    if (
      !call &&
      q.from &&
      !selected.some((i) => localDate(this.time(i) * SECOND, q.from!.zone) === q.date)
    ) {
      const byService = new Map<string, number[]>()
      for (const i of hits) {
        const code = asCallsign(this.row(i)[0])
        const service = byService.get(code) ?? []
        service.push(i)
        byService.set(code, service)
      }
      selected = [...byService.values()]
        .sort((a, b) => byOperator(a[0], b[0]) || b.length - a.length)
        .slice(0, preferred.size ? 12 : 8)
        .flatMap((rows) => rows.slice(0, 7))
    }
    for (const i of selected) {
      const bucket = (i >= this.cutoff ? '07/' : '') + (this.offset(i) >> 9)
      if (!buckets.has(bucket)) buckets.set(bucket, [])
      buckets.get(bucket)!.push(i)
    }
    let unavailable = 0
    const records = await Promise.all(
      [...buckets.entries()].map(async ([id, rows]) => {
        try {
          const data = decodeJson<number[][]>(await this.load(id))
          return rows
            .map((i) => decode(this.row(i), data[this.offset(i) % 512], dir))
            .filter((x) => x != null)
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
    bundled = Promise.all(['index', '07/index'].map((id) => loadAsset(id)))
      .then(([winter, summer]) => new Archive(winter, loadAsset, summer))
      .catch((error) => {
        bundled = undefined
        throw error
      })
  return bundled
}

type StepSeries = number[][][] | null
export interface AircraftData {
  icao24?: string | null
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

function fragment(data: AircraftData, dir: Directory) {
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
  if (!samples.length) return null
  const endpoint = (id: string | null, point: Observation) => {
    if (!id && (point.altitude ?? 0) > 7000) return null
    const port = dir.airport(id) ?? dir.nearestAirport(point)
    if (!port || distance(point, port) > 14) return null
    if (point.altitude != null && Math.abs(point.altitude - port.ground) > 1400) return null
    return port
  }
  const from = endpoint(data.start_airport_ident, samples[0])
  const to = endpoint(data.end_airport_ident, samples.at(-1)!)
  return { call: normalized(data.callsign), samples, from, to }
}

export function fromRemote(data: AircraftData, dir: Directory): ObservationSet | null {
  const f = fragment(data, dir)
  if (!f?.from || !f.to || f.samples.length < 3) return null
  return { ...f, from: f.from, to: f.to, provider: 'adsb.aero' }
}

/** Oceanic reception can disappear on one side of midnight and resume
 * the next day. Join only consecutive airborne fragments in one response.
 * The transponder address is a temporary grouping key, never saved. */
export function remoteObservations(flights: AircraftData[], dir: Directory) {
  type Part = NonNullable<ReturnType<typeof fragment>>
  const byAircraft = new Map<string, Part[]>()
  const tracks: ObservationSet[] = []
  for (const flight of flights) {
    const part = fragment(flight, dir)
    if (!part) continue
    const id = flight.icao24?.toLowerCase()
    if (!id || !/^[0-9a-f]{6}$/.test(id) || id === '000000' || id === 'ffffff') {
      if (part.from && part.to && part.samples.length >= 3)
        tracks.push({ ...part, from: part.from, to: part.to, provider: 'adsb.aero' })
      continue
    }
    if (!byAircraft.has(id)) byAircraft.set(id, [])
    byAircraft.get(id)!.push(part)
  }
  function canConnect(a: Part, b: Part) {
    if (a.to || b.from || asCallsign(a.call) !== asCallsign(b.call)) return false
    const x = a.samples.at(-1)!,
      y = b.samples[0]
    const span = (y.t - x.t) / HOUR
    if (span <= 0 || span > 10 || b.samples.at(-1)!.t - a.samples[0].t > 24 * HOUR) return false
    // Both sides must be aloft. This excludes ground stops, reused flight
    // numbers, and unobserved short hops near an airport.
    if ([x, y].some((p) => p.altitude == null || p.altitude - (p.ground ?? 0) < 1800)) return false
    const km = distance(x, y)
    return (
      km <= 1 + span * 1350 &&
      km >= span * 380 - 10 &&
      Math.abs(y.altitude! - x.altitude!) <= 180 + span * 3600 * 32
    )
  }
  for (const list of byAircraft.values()) {
    let tail: Part | undefined
    for (const part of list.sort((a, b) => a.samples[0].t - b.samples[0].t)) {
      if (part.from) tail = part
      else if (tail && canConnect(tail, part)) {
        part.samples[0].gap = true
        tail.samples.push(...part.samples)
        tail.to = part.to
      } else tail = undefined
      if (tail?.from && tail.to) {
        if (tail.samples.length >= 3)
          tracks.push({ ...tail, from: tail.from, to: tail.to, provider: 'adsb.aero' })
        tail = undefined
      }
    }
  }
  return tracks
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
export function exactCallsigns(number: string) {
  const call = asCallsign(number)
  const suffix = call.slice(3)
  const digits = suffix.match(/^\d+/)?.[0]
  const variants = new Set([call])
  if (digits)
    for (const width of [3, 4]) {
      const full = call.slice(0, 3) + digits.padStart(width, '0') + suffix.slice(digits.length)
      if (full.length <= 8 && asCallsign(full) === call) variants.add(full)
    }
  const raw = normalized(number)
  const typed = /^[A-Z]{3}\d/.test(raw) ? raw : call.slice(0, 3) + raw.slice(2)
  if (typed.length <= 8 && asCallsign(typed) === call) variants.add(typed)
  return variants.size === 1 ? callsignFilter(call) : { or: [...variants].map(callsignFilter) }
}
export async function onlineSearch(
  q: FlightQuery,
  dir: Directory,
  signal?: AbortSignal,
  seasonAnchor?: string,
) {
  const coverage = await archiveRange(signal)
  const day =
    seasonAnchor &&
    seasonAnchor >= coverage.first_date &&
    seasonAnchor < q.date &&
    q.date > coverage.last_date
      ? seasonAnchor
      : q.date
  const date = Date.parse(day + 'T00:00Z')
  const last = Date.parse(coverage.last_date + 'T00:00Z')
  if (q.date < coverage.first_date)
    throw new Error('The online archive begins on ' + coverage.first_date + '.')
  const call = asCallsign(q.number)
  if (!call && !(q.from && q.to)) throw new Error('Enter a flight number or both airports.')
  if (call && !/^[A-Z]{3}[A-Z0-9]{1,5}$/.test(call))
    throw new Error('Try the three-letter operating callsign or search by both airports.')
  const match = call
    ? exactCallsigns(q.number)
    : { and: [pairFilter(q.from!, 'start'), pairFilter(q.to!, 'end')] }
  const options = {
    match,
    window_days: 7,
    end_date: new Date(
      Math.min(
        last + DAY,
        (q.from && candidates(shiftDate(q.date, 1), '00:00', q.from.zone)[0]) ??
          date + DAY + 14 * HOUR,
      ),
    ).toISOString(),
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
  for (const track of remoteObservations(result.flights, dir)) {
    if (call && asCallsign(track.call) !== call) continue
    if ((!q.from || distance(q.from, track.from) < 1) && (!q.to || distance(q.to, track.to) < 1))
      observations.push(track)
  }
  return { observations, coverage }
}

export function optionsForFlight(q: FlightQuery, sets: ObservationSet[]): Leg[] {
  const byPair = new Map<string, History[]>()
  const rejected = new Map<string, number>()
  for (const input of sets) {
    const id =
      asCallsign(input.call) +
      '/' +
      (input.from.icao || input.from.code) +
      '-' +
      (input.to.icao || input.to.code)
    const h = cleanTrack(input)
    if (!h) {
      rejected.set(id, (rejected.get(id) ?? 0) + 1)
      continue
    }
    const group = byPair.get(id) ?? []
    // An online return and a compact track can refer to the same observation.
    if (group.some((v) => Math.abs(v.start - h.start) < 10 * 60 * SECOND)) continue
    group.push(h)
    byPair.set(id, group)
  }
  const options: Leg[] = []
  for (const [id, tracks] of byPair) {
    const { from, to } = tracks[0]
    const observed = tracks.filter((h) => localDate(h.start, h.from.zone) === q.date)
    const label = normalized(q.number) || asTicket(tracks[0].call)
    if (observed.length) {
      for (const actual of observed) {
        options.push(
          flightFromHistory(
            [
              actual,
              ...tracks.filter(
                (h) => h.date < q.date && asCallsign(h.call) === asCallsign(actual.call),
              ),
            ],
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
