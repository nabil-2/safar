import type { Coordinate, Observer } from '../astro/math'
import type { EventKey, Rules } from '../astro/rules'
import type { Basis } from '../astro/schedule'

export interface Place extends Coordinate {
  name: string
  code?: string
  icao?: string
  region?: string
  zone: string
  ground: number
  elevationSource?:
    'airport' | 'city' | 'coarse' | 'detailed' | 'manual' | 'device' | 'track' | 'unknown'
}

export interface Location extends Place, Observer {
  horizonSource: 'manual' | 'ground' | 'terrain' | 'sea'
}

export interface TrackPoint extends Observer {
  t: number
  ground: number
  /** Segment leading INTO this point crosses a reception gap. */
  gap?: boolean
}

export type Mode = 'flight' | 'road' | 'bus' | 'rail' | 'track' | 'layover'
export const modeNames: Record<Mode, string> = {
  flight: 'Flight',
  road: 'Drive',
  bus: 'Bus',
  rail: 'Train',
  track: 'Track',
  layover: 'Layover',
}
export type Source =
  'recorded' | 'forecast' | 'airports' | 'osrm' | 'railway' | 'waypoints' | 'import' | 'wait'
export interface Maneuver {
  t: number
  instruction: string
  km: number
}
export interface Evidence {
  archive: 'adsb.lol' | 'adsb.aero'
  callsign: string
  proxy?: boolean
  date: string
  n: number
  rejected: number
  dropped: number
  gapMinutes: number
  gapCount: number
  minMinutes: number
  maxMinutes: number
  medianMinutes: number
  /** Date(s) of the actual flights underlying an estimate. */
  observations: string[]
  donorDates?: string[]
  borrowedMinutes?: number
  modelledMinutes?: number
  departureSpread?: number
}
export interface Leg {
  mode: Mode
  source: Source
  from: Place
  to: Place
  points: TrackPoint[]
  label?: string
  evidence?: Evidence
  /** Accepted paths on other dates. Original UTC instants are preserved
   * to support repeated time changes without compounding interpolation. */
  alternatives?: { date: string; archive: Evidence['archive']; points: TrackPoint[] }[]
  timing?: FlightTiming
  directions?: Maneuver[]
  notes?: string[]
  km?: number
}
/** Independent timing evidence. These records have no intermediate positions. */
export interface FlightTiming {
  call: string
  kind: 'dated' | 'recent' | 'seasonal' | 'earlier-coverage'
  firstDate: string
  lastDate: string
  n: number
  excluded: number
  departure: number
  durationMinutes: number
  minMinutes: number
  maxMinutes: number
  departureSpread?: number
}
export interface Crossing {
  key: EventKey
  t: number
  /** Minute as displayed under the selected rounding convention. */
  display: number
  point: TrackPoint
  basis: Basis
  skippedOffset?: boolean
  conflict?: boolean
  direction: 'forward' | 'reverse' | 'rule-change'
  leg: number
  zone: string
}
export interface Journey {
  id: string
  name: string
  legs: Leg[]
  rules: Rules
  events: Crossing[]
  savedAt: number
  version: 1
}
