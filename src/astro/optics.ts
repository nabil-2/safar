import { acos, asin, atan2, cos, sin, tan, type Observer } from './math'
import type { Rules } from './rules'

const A = 6378137,
  B = 6356752.314
export const LARGE_RADIUS = 976.42 / 3600
const SMALL_RADIUS = 959.63 / 1.01675 / 3600

/** Local horizon dip, with the separate refraction of the depressed horizon.
 * The approximation for refraction is terrestrial. Bound it by the dip when
 * exploring altitudes far outside the atmosphere. Ch. 4, eqs. 4.55–58, 4.76.
 */
export function horizonDips({ lat, altitude, horizon }: Observer) {
  const x = A * cos(lat),
    y = B * sin(lat)
  const radius = Math.hypot(A * x, B * y) / Math.hypot(x, y)
  const h = Math.max(0, altitude - horizon)
  const geometric = acos(radius / (radius + h))
  const refraction = (0.17 / 60) * Math.sqrt(Math.min(h, 20000))
  return { geometric, refraction, effective: Math.max(0, geometric - refraction) }
}

/** Equation 4.49 in a form that stays finite at the poles. */
function parallax(lat: number, height: number, h: number, au: number) {
  const u = atan2(B * sin(lat), A * cos(lat))
  const rho = Math.hypot(
    cos(u) + (height / A) * cos(lat),
    (B / A) * sin(u) + (height / A) * sin(lat),
  )
  return asin(rho * sin(8.794 / 3600 / au) * cos(h))
}

function bend(h: number, r: Rules) {
  return (
    Math.max(0, 1.02 / (60 * tan(h + 10.3 / (h + 5.11)))) *
    (r.pressure / 1010) *
    (283 / (273 + r.temperature))
  )
}

export function optics(site: Observer, r: Rules, au: number, city = false) {
  const thesis = r.corrections === 'thesis'
  const radius = thesis ? LARGE_RADIUS : 16 / 60
  const dip = r.dip ? horizonDips(site).effective : 0
  const px = (h: number) => parallax(site.lat, site.horizon, h + 8.794 / 3600, au)
  const geo = (h: number) => h + (thesis ? px(h) : 0)
  const riseSet = (morning: boolean) =>
    geo(-radius - r.refraction / 60 - (morning && city ? 0 : dip))
  // For a single traveller both horizon crossings and both ends of twilight
  // move with altitude. At city scale the latest morning uses minimum height.
  const dawn = geo(-r.fajrAngle - (city ? 0 : dip))
  const twilight = (a: number) => geo(-a - (thesis ? radius : 0) - dip)
  return {
    radius,
    dip,
    sunrise: riseSet(true),
    sunset: riseSet(false),
    dawn,
    twilight,
    auxiliary: -10 - (thesis ? radius : 0),
    bright: geo(5 - radius - bend(5, r)),
    shadow(zenithDistance: number, factor: number) {
      if (zenithDistance >= 90) return NaN
      const length = tan(Math.max(0, zenithDistance - (thesis ? SMALL_RADIUS : 0)))
      const h = atan2(1, length + factor) - (thesis ? LARGE_RADIUS : 0)
      return thesis ? h + px(h) - bend(Math.max(0, h), r) : h
    },
  }
}
