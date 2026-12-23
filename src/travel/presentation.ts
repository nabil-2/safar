import { mainKeys, type EventKey } from '../astro/rules'
import { zoneAt, candidates, localDate } from '../geo/time'
import { startOf, endOf, shortName } from './path'
import type { Crossing, Leg, TrackPoint } from './types'

export const primaryEvent = (k: EventKey) => mainKeys.some((v) => k === v)
export type ClockMode = 'departure' | 'arrival' | 'local' | 'utc'
export const modeChoices: Record<ClockMode, string> = {
  departure: 'Departure time',
  arrival: 'Destination time',
  local: 'Local along route',
  utc: 'UTC',
}
export function eventZone(legs: Leg[], mode: ClockMode, local: string) {
  return mode === 'utc'
    ? 'UTC'
    : mode === 'local'
      ? local
      : mode === 'departure'
        ? legs[0].from.zone
        : legs.at(-1)!.to.zone
}
export function atZone(point: TrackPoint, leg: Leg) {
  if (leg.mode === 'layover' || point.t <= startOf(leg)) return leg.from.zone
  if (point.t >= endOf(leg)) return leg.to.zone
  return zoneAt(point)
}
export const localNoon = (point: TrackPoint, zone: string) =>
  candidates(localDate(point.t, zone), '12:00', zone)[0] ?? point.t
export function trackDescription(leg: Leg) {
  if (leg.mode === 'layover') return 'Layover in ' + shortName(leg.from)
  return [
    leg.mode === 'flight' ? leg.label : undefined,
    shortName(leg.from) + ' → ' + shortName(leg.to),
  ]
    .filter(Boolean)
    .join(' · ')
}
export type Row = {
  t: number
  zone: string
  leg: number
  label: string
  event?: Crossing
  end?: boolean
}
export function timeline(legs: Leg[], events: Crossing[], full = false): Row[] {
  const rows: Row[] = []
  for (const [i, l] of legs.entries()) {
    if (l.mode === 'layover') continue
    rows.push({ t: startOf(l), zone: l.from.zone, leg: i, label: 'Depart ' + shortName(l.from) })
    rows.push({
      t: endOf(l),
      zone: l.to.zone,
      leg: i,
      label: 'Arrive ' + shortName(l.to),
      end: true,
    })
  }
  for (const e of events)
    if (full || primaryEvent(e.key)) {
      const leg = legs[e.leg]
      rows.push({
        t: e.t,
        zone: leg.mode === 'layover' ? leg.from.zone : e.zone,
        leg: e.leg,
        event: e,
        label: trackDescription(leg),
      })
    }
  return rows.sort((a, b) => a.t - b.t)
}
