import { acos, asin, bisect, cos, HOUR, MIN, sin, type Observer } from './math'
import { hourAngle, passage, solarAltitude, sun } from './sun'
import { earliest, type EventKey, type Rules } from './rules'
import { optics } from './optics'

export interface Bounds {
  north: number
  south: number
  east: number
  west: number
}
export type Basis =
  | 'cutoff'
  | 'solar'
  | 'adjusted'
  | 'interval'
  | 'midnight'
  | 'short-night'
  | 'moonsighting'
  | 'seasonal'
  | 'reference'
  | 'duration'
  | 'nearest'
  | 'fraction'
  | 'polar'
  | 'unavailable'
export interface Moment {
  time: number | null
  basis: Basis
  skippedOffset?: boolean
  conflict?: boolean
}
export type Times = Record<EventKey, Moment>
export const missing = (): Moment => ({ time: null, basis: 'unavailable' })
export const at = (time: number, basis: Basis = 'solar'): Moment =>
  Number.isFinite(time) ? { time, basis } : missing()
export const shift = (event: Moment, minutes: number): Moment =>
  event.time === null ? event : at(event.time + minutes * MIN, event.basis)
export const isEstimate = (basis: Basis) =>
  [
    'polar',
    'seasonal',
    'short-night',
    'moonsighting',
    'reference',
    'duration',
    'nearest',
    'fraction',
    'midnight',
  ].includes(basis)

interface Frame {
  noon: number
  before: number
  after: number
  lon: number
}

function frame(near: number, lon: number): Frame {
  const noon = passage(near, lon)
  return {
    noon,
    lon,
    before: passage(noon - 12 * HOUR, lon, true),
    after: passage(noon + 12 * HOUR, lon, true),
  }
}

// Use the instantaneous equation of time at each step. Typically converges in
// 3–5 iterations. Fall back to bracketing near grazing or polar crossings.
function crossing(f: Frame, lat: number, target: number, morning: boolean): number {
  if (!Number.isFinite(target) || target < -90 || target > 90) return NaN
  const side = morning ? -1 : 1
  const lower = morning ? f.before : f.after
  const start = morning ? lower : f.noon,
    end = morning ? f.noon : lower
  const n = sun(f.noon)
  const phi = sin(lat),
    coefficient = cos(lat),
    desired = sin(target)
  let t = f.noon
  for (let i = 0; i < 7; i++) {
    const s = i === 0 ? n : sun(t)
    const v = (desired - phi * sin(s.dec)) / (coefficient * cos(s.dec))
    if (v > 1 || v < -1 || !Number.isFinite(v)) break
    const next = f.noon + side * acos(v) * 4 * MIN - (s.equation - n.equation) * MIN
    if (Math.abs(next - t) < 0.1 && next >= start && next <= end) return next
    t = next
  }
  function delta(t: number) {
    const s = sun(t)
    return (
      (phi * sin(s.dec) + coefficient * cos(s.dec) * cos(hourAngle(t, f.lon, s)) - desired) * side
    )
  }
  if (delta(start) >= 0 && delta(end) <= 0) return bisect(delta, start, end)
  return NaN
}

function limbTime(
  f: Frame,
  lat: number,
  morning: boolean,
  r: Rules,
  radius: number,
  setting: number,
) {
  const s = sun(f.noon)
  const zenith = Math.abs(lat - s.dec),
    side = morning ? -1 : 1
  if (r.noon === 'transit') return f.noon
  if (r.noon === 'perceptible') {
    const t = crossing(f, lat, 90 - zenith - 1 / 60, morning)
    if (Number.isFinite(t) && Math.abs(t - f.noon) < HOUR) return t
    return NaN
  }
  if (r.noon === 'disk') {
    // At tangency, angular distance to the meridian great circle is the semidiameter.
    return f.noon + side * 4 * MIN * asin(sin(radius) / cos(s.dec))
  }
  const sunset = crossing(f, lat, setting, false)
  const geometric = crossing(f, lat, 0, false)
  return f.noon + side * (sunset - geometric)
}

function summerMinimum(lat: number) {
  return Math.abs(lat) + 23.438 - 90
}

export function rawDay(site: Observer, near: number, r: Rules, box?: Bounds): Times {
  const east = frame(near, box?.east ?? site.lon)
  const west = box ? frame(near, box.west) : east
  const n = sun(west.noon)
  const latitudes = box ? [box.south, box.north] : [site.lat]
  const far = latitudes.reduce((a, b) => (Math.abs(a) > Math.abs(b) ? a : b))
  const close = latitudes.reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b))
  const o = optics(site, r, n.distance, !!box)
  const method = r.corrections === 'thesis' && r.high !== 'none'
  const result = {} as Times
  const set = (key: EventKey, t: number, basis: Basis = 'solar') => (result[key] = at(t, basis))
  const lower = (f: Frame, lat: number, am: boolean) =>
    solarAltitude(lat, sun(am ? f.before : f.after).dec, 180)
  function find(key: EventKey, h: number, am: boolean, basis: Basis = 'solar', lat?: number) {
    const first = earliest(key)
    const f = first ? east : west
    let time = crossing(f, lat ?? latitudes[0], h, am)
    if (box && lat == null) {
      const other = crossing(f, latitudes[1], h, am)
      time = first ? Math.min(time, other) : Math.max(time, other)
    }
    return set(key, time, basis)
  }
  const softened = (min: number, nominal: number, target: number) => {
    if (!method) return target
    if (min > nominal) return NaN
    const summer = Math.min(nominal, summerMinimum(far))
    return Math.max(target, (summer + min) / 2)
  }
  const m = lower(east, far, true),
    eve = lower(west, far, false)
  const ordinary = (key: EventKey, h: number, am: boolean, base: number) => {
    const goal = softened(am ? m : eve, base, h)
    return find(key, goal, am, goal === h ? 'solar' : 'adjusted')
  }

  set('transit', west.noon)
  set('midnight', west.after)
  ordinary('sunrise', o.sunrise, true, -0.5)
  ordinary('sunset', o.sunset, false, -0.5)
  if (r.maghribAngle > 0) find('maghrib', -r.maghribAngle - o.dip, false)
  else result.maghrib = result.sunset
  ordinary('imsak', o.twilight(r.imsakAngle), true, -r.imsakAngle)
  const midnightDawn =
    r.high === 'midnight' ||
    (method &&
      r.extraFajr &&
      (r.dawnPolicy === 'midnight' ||
        (r.dawnPolicy === 'auto' && ['seasonal', 'third'].includes(r.high))))
  if (
    result.imsak.time == null &&
    midnightDawn &&
    m < 0 &&
    (result.sunrise.time != null || 90 - Math.abs(far - n.dec) < 0) &&
    m >= -r.imsakAngle
  ) {
    set('imsak', east.before, 'midnight')
  }
  find('fajr', o.dawn, true)
  if (method && r.extraFajr && result.imsak.time != null) {
    // At the transition one edge of a city may still reach the Fajr
    // depression while the poleward edge no longer does. Use the surviving
    // crossing before considering the lower-passage rule (eqs. 6.16–17).
    if (box && result.fajr.time == null) find('fajr', o.dawn, true, 'solar', close)
    if (lower(west, close, true) >= o.dawn - 1 / 60) {
      find('fajr', lower(west, close, true) + 1 / 60, true, 'midnight', close)
    }
    const cap = result.imsak.time + r.maxFajrDelay * MIN
    if (r.maxFajrDelay && (result.fajr.time == null || result.fajr.time > cap))
      set('fajr', cap, result.imsak.basis === 'midnight' ? 'midnight' : 'adjusted')
  }
  if (!r.extraFajr) result.imsak = shift(result.fajr, -r.imsakLead)
  find('isfar', o.auxiliary, true)
  find('stars', o.auxiliary, false)
  find('ishraq', o.bright, true)
  find('isfirar', o.bright, false)

  // The maximum noon zenith distance determines the longest initial shadow.
  const zenith = Math.max(
    ...latitudes.flatMap((lat) => [Math.abs(lat - n.dec), Math.abs(lat - sun(east.noon).dec)]),
  )
  for (const [k, f, am] of [
    ['istiwa', east, true],
    ['dhuhr', west, false],
  ] as const) {
    const lat = latitudes.reduce((a, b) => (Math.abs(a - n.dec) < Math.abs(b - n.dec) ? a : b))
    const t = limbTime(f, lat, am, r, o.radius, o.sunset)
    const polar = zenith >= 90 || !Number.isFinite(t) || Math.abs(lat) >= 89.99999
    if (polar) {
      if (k === 'dhuhr' && r.polar !== 'none' && r.high !== 'none') set(k, f.noon, 'polar')
      else result[k] = missing()
    } else set(k, t)
  }
  for (const factor of [1, 2] as const) {
    const key = factor === 1 ? 'asr1' : 'asr2'
    const event = find(key, o.shadow(zenith, factor), false)
    if (
      event.time != null &&
      (result.dhuhr.time == null ||
        event.time <
          result.dhuhr.time +
            (method ? 5 : r.high !== 'none' && r.polar !== 'none' ? 1 : 0) * MIN ||
        (result.sunset.time != null && event.time >= result.sunset.time))
    )
      result[key] = missing()
  }
  const red = o.twilight(r.redAngle)
  let target = red
  if (method && eve >= -r.redAngle && eve <= -r.redAngle + 0.5) target = eve + 1 / 60
  else if (method) target = softened(eve, -r.redAngle, red)
  find('red', target, false, red === target ? 'solar' : 'adjusted')
  ordinary('white', o.twilight(r.whiteAngle), false, -r.whiteAngle)
  return result
}
