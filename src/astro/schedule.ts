import { DAY, MIN, clamp, lerp, type Observer } from './math'
import {
  at,
  missing,
  shift,
  rawDay,
  type Times,
  type Moment,
  type Bounds,
  type Basis,
} from './daylight'
import { mainKeys, rounded, type Rules, type EventKey } from './rules'
import { sun } from './sun'
import { seasonalMinutes } from './season'

export { isEstimate, type Times, type Moment, type Bounds, type Basis } from './daylight'
type Twilight = 'red' | 'white' | 'imsak' | 'fajr'
const dawnSide = (key: Twilight) => key === 'fajr' || key === 'imsak'
const referenceRules = (r: Rules): Rules => ({
  ...r,
  high: 'none',
  polar: 'none',
  portion: 'missing',
})
const referenceSite = (o: Observer, lat: number): Observer => ({
  ...o,
  lat: Math.sign(o.lat || 1) * lat,
  altitude: 0,
  horizon: 0,
})

function between(a: Moment, b: Moment, f: number, basis: Basis = 'interval'): Moment {
  if (a.time == null || b.time == null || b.time <= a.time) return missing()
  return at(lerp(a.time, b.time, f), a.basis === 'polar' || b.basis === 'polar' ? 'polar' : basis)
}

function searchRegular(site: Observer, t: number, r: Rules, key: Twilight | 'sunset') {
  // Search symmetrically. A lower passage filter avoids hundreds of complete
  // daily solves at the poles. Prefer the earlier date in a tie.
  const limit =
    key === 'sunset'
      ? 2
      : key === 'red'
        ? r.redAngle
        : key === 'fajr'
          ? r.fajrAngle
          : key === 'imsak'
            ? r.imsakAngle
            : r.whiteAngle
  for (let i = 1; i <= 183; i++) {
    for (const tt of [t - i * DAY, t + i * DAY]) {
      const dec = sun(tt).dec
      if (Math.abs(site.lat + dec) > 90 - limit + 1 || Math.abs(site.lat - dec) > 91) continue
      const candidate = rawDay(site, tt, referenceRules(r))
      if (
        candidate.sunrise.time != null &&
        candidate.sunset.time != null &&
        candidate[key].time != null
      ) {
        return { day: candidate, t: tt }
      }
    }
  }
  return null
}

// Preserve every viable local boundary. Fit missing consecutive events between
// the two surviving neighbours using the proportions of the reference day
// (chapter 6, equations 6.35 and 6.36). Noon remains an anchor at the poles.
function resolvePolar(prev: Times, next: Times, site: Observer, r: Rules) {
  if (r.polar === 'none' || r.high === 'none') return
  const t = prev.transit.time!
  const start = prev.dhuhr.time ?? t
  const end = next.dhuhr.time ?? next.transit.time!
  const rr = referenceRules(r)
  if (r.corrections === 'thesis') {
    const dawn = next.imsak.time
    if (
      dawn != null &&
      next.sunrise.time != null &&
      prev.sunset.time != null &&
      (dawn - prev.sunset.time < 5 * MIN || next.sunrise.time - dawn < 5 * MIN)
    ) {
      prev.maghrib = prev.sunset = next.imsak = next.fajr = next.sunrise = missing()
    }
  }
  if (
    prev.sunset.time != null &&
    next.sunrise.time != null &&
    prev.asr1.time != null &&
    prev.asr2.time != null
  )
    return

  const latitude = clamp(r.latitude, 0, 48)
  const obs = referenceSite(site, latitude)
  const near = r.polar === 'nearest' ? searchRegular(site, t, r, 'sunset') : null
  const p = near?.day ?? rawDay(obs, t, rr)
  const q = rawDay(near ? site : obs, (near?.t ?? t) + DAY, rr)
  const keys: [Times, Times, EventKey][] = [
    [prev, p, 'dhuhr'],
    [prev, p, 'asr1'],
    [prev, p, 'asr2'],
    [prev, p, 'sunset'],
    [prev, p, 'red'],
    [next, q, 'imsak'],
    [next, q, 'fajr'],
    [next, q, 'sunrise'],
    [next, q, 'dhuhr'],
  ]
  const base = p.dhuhr.time ?? p.transit.time!
  const span = (q.dhuhr.time ?? q.transit.time!) - base
  const expected = [0, 0.13, 0.18, 0.25, 0.32, 0.68, 0.7, 0.75, 1]
  const source = keys.map(([, ref, k]) => ref[k].time)
  const positions = source.map((v, i) => (v == null ? expected[i] : (v - base) / span))
  // Unavailable reference events are located proportionally between the
  // nearest valid reference positions, including a full polar night.
  for (let i = 1; i < keys.length - 1; i++) {
    if (source[i] == null) {
      let j = i + 1
      while (j < keys.length - 1 && source[j] == null) j++
      positions[i] = lerp(
        positions[i - 1],
        positions[j],
        (expected[i] - expected[i - 1]) / (expected[j] - expected[i - 1]),
      )
    }
  }
  const real = keys.map(([d, , key]) => d[key].time)
  real[0] = start
  real[real.length - 1] = end
  let left = 0
  for (let i = 1; i < keys.length; i++) {
    if (real[i] == null) continue
    for (let j = left + 1; j < i; j++) {
      const [d, , key] = keys[j]
      if (
        key === 'red' &&
        prev.sunset.time != null &&
        next.sunrise.time != null &&
        ![prev.sunset, next.sunrise].some((m) => m.basis === 'polar')
      )
        continue
      const a = real[left]!,
        b = real[i]!
      const w = (positions[j] - positions[left]) / (positions[i] - positions[left])
      const proportional = lerp(a, b, Number.isFinite(w) ? clamp(w, 0, 1) : (j - left) / (i - left))
      const local = start + positions[j] * (end - start)
      const useLocal = r.polar !== 'proportional' && local > a && local < b
      d[key] = at(useLocal ? local : proportional, 'polar')
    }
    left = i
  }
  if (prev.maghrib.time == null && prev.sunset.time != null) prev.maghrib = prev.sunset
}

function referenceInterval(
  site: Observer,
  time: number,
  r: Rules,
  key: Twilight,
  begin: number,
  end: number,
  bounds?: Bounds,
): Moment {
  const morning = dawnSide(key)
  const rr = referenceRules(r)
  const lat = key === 'white' ? r.whiteLatitude : r.latitude
  const tryNight = (o: Observer, near: number, kind: Basis): Moment => {
    const am = rawDay(o, near + DAY, rr)
    const pm = rawDay(o, near, rr)
    const a = pm.sunset.time,
      b = am.sunrise.time
    const event = morning ? am[key].time : pm[key].time
    if (a == null || b == null || event == null || !(a < event && event < b)) return missing()
    if (kind === 'duration' || kind === 'nearest') {
      const proposed = morning ? end - (b - event) : begin + (event - a)
      if (proposed > begin && proposed < end) return at(proposed, kind)
    }
    return at(lerp(begin, end, (event - a) / (b - a)), kind)
  }
  if (r.high === 'seasonal') {
    // Reflect latitude to invert the sign of the declination terms while
    // retaining the actual progression of the equation of time (eq. 6.28).
    // Ratios are measured at one location. For city coverage use the
    // poleward edge governing disappearance of twilight in summer.
    const edge = bounds ? (site.lat >= 0 ? bounds.north : bounds.south) : site.lat
    const v = tryNight({ ...site, lat: -edge, lon: bounds?.west ?? site.lon }, time, 'seasonal')
    if (v.time != null) return v
  }
  if (r.high === 'nearest') {
    const closest = searchRegular(site, time + (morning ? DAY : 0), r, key)
    if (closest) {
      const event = tryNight(site, closest.t - (morning ? DAY : 0), 'nearest')
      if (event.time != null) return event
    }
  }
  for (const candidate of [lat, Math.min(lat, 40), 0]) {
    const v = tryNight(
      referenceSite(site, candidate),
      time,
      r.high === 'duration' ? 'duration' : 'reference',
    )
    if (v.time != null) return v
  }
  return missing()
}

/** One night runs from this day's sunset through the following sunrise. */
function resolveNight(prev: Times, next: Times, site: Observer, r: Rules, box?: Bounds) {
  resolvePolar(prev, next, site, r)
  if (r.high === 'none') return
  const a = prev.sunset.time,
    b = next.sunrise.time
  if (a == null || b == null || b <= a) return
  const dark = b - a
  const thesis = r.corrections === 'thesis'
  const estimate = (key: Twilight, angle: number) => {
    const am = dawnSide(key)
    const d = am ? next : prev
    const current = d[key].time
    if (r.high === 'moonsighting') {
      const curve = seasonalMinutes(d.transit.time!, site.lat, site.lon, am) * MIN
      const limit = Math.min(curve, Math.abs(site.lat) >= 55 ? dark / 7 : dark / 2)
      if (
        current == null ||
        current <= a ||
        current >= b ||
        (am ? b - current : current - a) > limit
      ) {
        d[key] = at(am ? b - limit : a + limit, 'moonsighting')
      }
      return
    }
    const fraction =
      r.high === 'seventh' ? 1 / 7 : r.high === 'half' ? 0.5 : r.high === 'angle' ? angle / 60 : 0
    if (
      current != null &&
      current > a &&
      current < b &&
      (!fraction || r.portion === 'missing' || (am ? b - current : current - a) <= dark * fraction)
    )
      return
    if (fraction) {
      d[key] = at(am ? b - dark * fraction : a + dark * fraction, 'fraction')
    } else if (r.high === 'midnight' || (r.high === 'third' && am)) {
      d[key] = am ? at(prev.midnight.time!, 'midnight') : missing()
    } else if (r.high === 'third') {
      d[key] = between(prev.sunset, r.extraFajr ? next.imsak : next.fajr, 1 / 3, 'fraction')
    } else {
      d[key] = referenceInterval(site, prev.transit.time!, r, key, a, b, box)
    }
  }
  if (r.extraFajr) estimate('imsak', r.imsakAngle)
  estimate('fajr', r.fajrAngle)
  if (!r.extraFajr) next.imsak = shift(next.fajr, -r.imsakLead)
  if (next.fajr.time != null && next.imsak.time != null && next.imsak.time > next.fajr.time) {
    next.imsak = next.fajr
  }
  for (const key of ['red', 'white'] as const) {
    const angle = key === 'red' ? r.redAngle : r.whiteAngle
    const dawn = r.extraFajr ? next.imsak.time : next.fajr.time
    if (thesis && dawn != null && prev[key].time != null && prev[key].time! > dawn - 5 * MIN) {
      prev[key] = at(dawn - 5 * MIN, 'cutoff')
    }
    estimate(key, angle)
    // An interval after dawn cannot serve as this night's Isha.
    if (
      dawn != null &&
      prev[key].time != null &&
      prev[key].time! > dawn &&
      prev[key].basis !== 'solar'
    ) {
      prev[key] = between(prev.sunset, r.extraFajr ? next.imsak : next.fajr, 1 / 3, 'fraction')
    }
  }
  // For a depression-based Maghrib, sunset can survive when the deeper
  // angle vanishes. Constrain the estimate to the actual evening interval.
  if (r.maghribAngle > 0) {
    const m = prev.maghrib.time
    const limit = (r.maghribAngle / 60) * dark
    const bound =
      [prev.red.time, prev.white.time, next.fajr.time, b].find(
        (v) => v != null && v > a && v < b,
      ) ?? b
    const absent = m == null || m <= a || m >= bound
    const share = r.high === 'angle' && r.portion === 'limit'
    if (absent || (share && m - a > limit)) {
      const relative = r.maghribAngle / Math.max(r.maghribAngle + 1, r.redAngle)
      const guess = share && a + limit < bound ? a + limit : lerp(a, bound, relative)
      prev.maghrib = at(guess, prev.sunset.basis === 'polar' ? 'polar' : 'fraction')
    }
  }
}

function selectIsha(day: Times, next: Times, site: Observer, r: Rules) {
  const white =
    r.twilight === 'white' ||
    (r.twilight === 'seasonal' && site.lat * sun(day.transit.time!).dec < 0)
  if (r.twilight === 'interval') {
    const delta = r.fixedIsha + (r.ramadan ? 30 : 0)
    day.isha =
      day.sunset.time == null
        ? missing()
        : at(day.sunset.time + delta * MIN, day.sunset.basis === 'polar' ? 'polar' : 'interval')
    // Keep a fixed Isha whenever it fits. If the selected safeguard is on,
    // a short night may instead require the configured twilight estimate.
    const nextDawn = r.extraFajr ? next.imsak.time : next.fajr.time
    if (
      r.protectInterval &&
      r.high !== 'none' &&
      day.isha.time != null &&
      nextDawn != null &&
      day.isha.time + r.offsets.isha * MIN >= nextDawn &&
      day.red.time != null &&
      day.red.time < nextDawn
    ) {
      day.isha = { ...day.red, basis: 'short-night' }
    }
  } else day.isha = white ? day.white : day.red
}

// At polar margins an entire period can be shorter than a preset's ordinary
// adjustment. Compare adjacent boundaries, including both nights, without
// moving a detection to an invented clock time. Keep the unshifted event
// for offending offsets if requested. Never mutate a shared solar marker.
function applyOffsets(prev: Times, day: Times, next: Times, r: Rules) {
  const keys = ['isha', ...mainKeys, 'fajr'] as const
  const chain = [prev.isha, ...mainKeys.map((key) => day[key]), next.fajr]
  const offsets = keys.map((key) => r.offsets[key])
  const skip = new Set<number>()
  const limited = r.guardOffsets && offsets.some((v) => v !== 0)
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1].time,
      b = chain[i].time
    if (a == null || b == null || !limited || b <= a) continue
    // Treat offsets aimed away from the interval as zero. They could
    // themselves be dropped in the neighbouring interval.
    const forward = Math.max(0, offsets[i - 1])
    const back = Math.max(0, -offsets[i])
    if ((forward + back) * MIN >= b - a) {
      if (forward) skip.add(i - 1)
      if (back) skip.add(i)
    }
  }
  const adjusted = chain.map((m, i) =>
    skip.has(i) ? { ...m, skippedOffset: true } : shift(m, offsets[i]),
  )
  mainKeys.forEach((key, i) => {
    day[key] = adjusted[i + 1]
  })
  for (let i = 1; i < adjusted.length; i++) {
    const a = adjusted[i - 1].time,
      b = adjusted[i].time
    if (a == null || b == null) continue
    if (rounded(a, keys[i - 1], r.rounding) >= rounded(b, keys[i], r.rounding)) {
      adjusted[i - 1].conflict = adjusted[i].conflict = true
    }
  }
}

export function schedule(site: Observer, near: number, r: Rules, box?: Bounds): Times {
  if (
    ![near, site.lat, site.lon, site.altitude, site.horizon].every(Number.isFinite) ||
    Math.abs(site.lat) > 90 ||
    Math.abs(site.lon) > 180
  )
    throw new RangeError('Check the time and coordinates.')
  const day = rawDay(site, near, r, box)
  const noon = day.transit.time!
  const prev = rawDay(site, noon - DAY, r, box)
  const next = rawDay(site, noon + DAY, r, box)
  resolveNight(prev, day, site, r, box)
  resolveNight(day, next, site, r, box)
  const dawn = r.extraFajr ? day.imsak : day.fajr
  const end =
    r.nightEnd === 'sunrise'
      ? next.sunrise
      : r.nightEnd === 'fajr' || !r.extraFajr
        ? next.fajr
        : next.imsak
  day.dahwa = between(dawn, day.sunset, 0.5)
  day.third = between(day.sunset, end, 1 / 3)
  day.half = between(day.sunset, end, 0.5)
  day.lastThird = between(day.sunset, end, 2 / 3)
  day.asr = r.shadow === 2 ? day.asr2 : day.asr1
  selectIsha(day, next, site, r)
  selectIsha(prev, day, site, r)
  applyOffsets(prev, day, next, r)
  return day
}

/** Rounding is exclusively a presentation decision. A moving observer is
 * solved against the unrounded instants, including during altitude changes. */
export function displayTime(times: Times, key: EventKey, r: Rules): number | null {
  const m = times[key]
  if (m.time == null) return null
  let t = rounded(m.time, m.basis === 'cutoff' ? 'imsak' : key, r.rounding)
  if (
    key === 'fajr' &&
    r.extraFajr &&
    r.corrections === 'thesis' &&
    r.maxFajrDelay > 0 &&
    times.imsak.time != null &&
    r.high !== 'none' &&
    (m.basis === 'adjusted' || m.basis === 'midnight')
  ) {
    t = Math.min(
      t,
      rounded(times.imsak.time, 'imsak', r.rounding) +
        (r.maxFajrDelay + (m.skippedOffset ? 0 : r.offsets.fajr)) * MIN,
    )
  }
  return t
}
