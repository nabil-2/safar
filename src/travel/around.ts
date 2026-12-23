import { DAY, MIN } from '../astro/math'
import { mainKeys, type PrayerKey, type Rules } from '../astro/rules'
import { displayTime, schedule, type Moment } from '../astro/schedule'
import { duration } from '../geo/time'
import { shortName } from './path'
import type { Journey, Leg } from './types'

interface Nearby extends Moment {
  key: PrayerKey
  time: number
  display: number
  gap: number
}

/** Separate fixed-site observations just outside an itinerary. Never extend
 * a flight's initial or final airborne fix backwards/forwards on the ground.
 * Include an intervening sunrise so Fajr isn't mistaken for a current window.
 */
function nearStop(leg: Leg, before: boolean, rules: Rules) {
  const place = before ? leg.from : leg.to
  const p = before ? leg.points[0] : leg.points.at(-1)!
  const airport = leg.mode === 'flight'
  const site = airport ? { ...place, altitude: place.ground + 1.7, horizon: place.ground } : p
  const candidates: Nearby[] = []
  const pivot = schedule(site, p.t, rules)
  const noon = pivot.transit.time!
  // The civil date can change at either a clock or a date-line boundary.
  // Search by solar cycle and compare absolute instants, then format locally.
  for (const day of [pivot, schedule(site, noon - DAY, rules), schedule(site, noon + DAY, rules)]) {
    for (const key of mainKeys) {
      const event = day[key]
      const time = event.time
      if (time == null) continue
      const gap = before ? p.t - time : time - p.t
      if (gap <= 1 || gap > DAY) continue
      candidates.push({ ...event, key, time, gap, display: displayTime(day, key, rules)! })
    }
  }
  candidates.sort((a, b) => a.gap - b.gap)
  const prayer = candidates.find((e) => e.key !== 'sunrise')
  const sunrise = candidates.find((e) => e.key === 'sunrise' && (!prayer || e.gap < prayer.gap))
  const when = before ? 'before departure' : 'after arrival'
  const interval = prayer && (prayer.gap < MIN ? 'Under 1 min' : duration(prayer.gap))
  return {
    name: shortName(place),
    zone: place.zone,
    airport,
    when,
    prayer,
    sunrise,
    label: interval ? interval + ' ' + when : 'No prayer start within 24 hours ' + when,
  }
}

export function aroundJourney({ legs, rules }: Pick<Journey, 'legs' | 'rules'>) {
  return [nearStop(legs[0], true, rules), nearStop(legs.at(-1)!, false, rules)]
}

export const stopNote = (airports: boolean) =>
  'Local clocks at each stop.' +
  (airports
    ? ' Airport times assume 1.7 m above level ground.'
    : ' Heights follow the first and last route points.')
