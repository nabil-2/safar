import { getDirectory } from '../geo/places'
import { loadTerrain } from '../geo/terrain'
import { localDate } from '../geo/time'
import { asCallsign, getArchive, optionsForFlight, onlineSearch, type FlightQuery } from './archive'
import {
  flightTimings,
  similarPaths,
  serviceCatalogue,
  lookupService,
  withFlightTimings,
  type Projection,
  type Service,
} from './services'
import { pause, endOf, startOf } from './path'
import type { Leg, Place } from './types'
import { HOUR } from '../astro/math'

export interface SearchOptions {
  online: boolean
  signal: AbortSignal
  extended?: boolean
  onRemote?: () => void
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'Flight search unavailable.')

/** Unscheduled landings and return legs can leave one or two observations
 * under an otherwise familiar number. Preserve specific dated observations,
 * but don't use an isolated diversion to displace a different known route. */
export function corroboratedRoutes(legs: Leg[], timings: Projection[], hints: Service[]) {
  const known = (v: { from: Place; to: Place }) =>
    !hints.length || hints.some(([, a, b]) => v.from.code === a && v.to.code === b)
  const paths = legs.filter((l) => l.source === 'recorded' || (l.evidence?.n ?? 0) >= 3 || known(l))
  const clocks = timings.filter((v) => v.timing.kind === 'dated' || v.timing.n >= 3 || known(v))
  const rejected = paths.length < legs.length || clocks.length < timings.length
  return { paths, clocks, rejected }
}

/** Shared by single flights, airport-pair search and the multi-flight form.
 * A failed remote request should never discard usable on-device history. */
export async function findFlights(
  query: FlightQuery,
  { online, signal, extended, onRemote }: SearchOptions,
) {
  const { number: code, date: flightDate } = query
  const [dir, archive] = await Promise.all([getDirectory(), getArchive(), loadTerrain()])
  signal.throwIfAborted()
  let warning = '',
    onlineHint = '',
    remote = false
  const [local, timings, catalogue] = await Promise.all([
    archive.search(query, dir).catch((e) => {
      warning = message(e)
      return []
    }),
    flightTimings(query, dir).catch(() => []),
    serviceCatalogue().catch(() => new Uint8Array()),
  ])
  signal.throwIfAborted()
  let legs = optionsForFlight(query, local)
  const historical =
    !legs.some((l) => l.source === 'recorded') && flightDate < localDate(Date.now(), 'UTC')
  const hints = code
    ? lookupService(catalogue, code).filter(([, a, b]) => dir.airport(a) && dir.airport(b))
    : []
  if (online && (extended || !corroboratedRoutes(legs, [], hints).paths.length || historical)) {
    remote = true
    onRemote?.()
    try {
      const anchor =
        !historical && timings.find((v) => v.timing.kind === 'seasonal')?.timing.lastDate
      const { observations, coverage } = await onlineSearch(query, dir, signal, anchor || undefined)
      signal.throwIfAborted()
      legs = optionsForFlight(query, [...observations, ...local])
      onlineHint =
        'Online history · ' +
        coverage.first_date +
        ' to ' +
        coverage.last_date +
        '. ' +
        (observations.length
          ? observations.length + ' matching tracks returned.'
          : 'No additional matching tracks returned.')
    } catch (e) {
      onlineHint = message(e)
    }
  }
  signal.throwIfAborted()
  const { paths, clocks, rejected } = corroboratedRoutes(legs, timings, hints)
  const substitutes = await similarPaths(archive, dir, query, paths, clocks, signal)
  signal.throwIfAborted()
  legs = withFlightTimings(query, [...paths, ...substitutes], clocks)
  const routes = hints.filter(([, a, b]) => !legs.some((l) => l.from.code === a && l.to.code === b))
  const notice = legs.length
    ? ''
    : rejected && routes.length
      ? 'Isolated observations conflict with the usual route. Check the airports and local times.'
      : routes.length
        ? 'No complete track or timing sample available. Check the historical route before using its airports.'
        : warning ||
          'No reliable track found. Check the operating callsign, try both airports or use your own times.'
  return { legs, routes, notice, onlineHint, remote }
}

/** The user can explicitly borrow a trajectory on the same pair when the
 * number on their ticket differs from the transmitted callsign. A recorded
 * flight under another number must remain an estimate for this ticket. */
export function ticketAlternatives(legs: Leg[], number: string, from: Place, to: Place) {
  const operator = asCallsign(number).slice(0, 3)
  const sameCarrier = (l: Leg) => l.evidence?.callsign.slice(0, 3) === operator
  return legs
    .filter((l) => l.evidence && l.from.code === from.code && l.to.code === to.code)
    .map((l): Leg => {
      const e = l.evidence!
      const ticket = number.trim().toUpperCase()
      if (asCallsign(e.callsign) === asCallsign(ticket)) return { ...l, label: ticket }
      return {
        ...l,
        label: ticket,
        source: 'forecast',
        evidence: { ...e, proxy: true },
        notes: [
          'Similar flight on the same airport pair. Check the times against your ticket.',
          'The path, height and initial times come from ' +
            e.callsign +
            '. A match to ' +
            ticket +
            ' is unconfirmed.',
          ...(l.notes?.slice(1) ?? []),
        ],
      }
    })
    .sort((a, b) => Number(sameCarrier(b)) - Number(sameCarrier(a)) || startOf(a) - startOf(b))
}

/** Pick a coherent path through alternative sectors. Price incompatible
 * airports or backwards times above any valid transfer, then prefer better
 * evidence and shorter waits. This never changes the chosen local dates. */
export function chooseConnections(options: Leg[][], previous?: Leg) {
  if (!options.length || options.some((choices) => !choices.length)) return []
  const cost = (a: Leg | undefined, b: Leg) => {
    if (!a) return 0
    const wait = (startOf(b) - endOf(a)) / HOUR
    try {
      pause(a, b)
    } catch {
      return a.to.code === b.from.code ? 100000 : 200000
    }
    // Avoid picking a very tight layover over another reasonable option.
    return Math.min(20, wait) + (wait < 0.5 ? 5 : 0)
  }
  let layer = [{ leg: previous, total: 0, indices: [] as number[] }]
  for (const choices of options) {
    const parents = layer
    layer = choices.map((leg, i) => {
      let best = Infinity,
        at = 0
      for (const [j, p] of parents.entries()) {
        const price = p.total + cost(p.leg, leg)
        if (price < best) {
          best = price
          at = j
        }
      }
      const quality =
        leg.source === 'recorded' ? 0 : leg.timing?.kind === 'dated' ? 2 : leg.evidence ? 4 : 6
      return { leg, total: best + quality + i / 10, indices: [...parents[at].indices, i] }
    })
  }
  return layer.sort((a, b) => a.total - b.total)[0].indices
}
