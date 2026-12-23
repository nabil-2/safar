import earth from '../data/vsop87d.json'
import coefficients from '../data/nutation.json'
import {
  DAY,
  DEG,
  HOUR,
  MIN,
  SECOND,
  asin,
  atan2,
  cos,
  norm,
  sin,
  tan,
  wrap,
  type Coordinate,
} from './math'

/** Geocentric apparent coordinates. Equation of time in minutes and distance in AU. */
export interface Sun {
  dec: number
  ra: number
  distance: number
  equation: number
}

function polynomial(t: number, values: number[]) {
  let total = 0
  for (let i = values.length - 1; i >= 0; i--) total = total * t + values[i]
  return total
}

// Acaroğlu §4.1, equations 4.20–26. Evaluate the analytic longitude
// derivative too, in rad / Julian millennium, for light travel time.
function series(terms: number[][], t: number, differentiate = false) {
  let value = 0,
    derivative = 0
  for (let i = terms.length - 1; i >= 0; i--) {
    let v = 0,
      d = 0
    const row = terms[i]
    for (let k = row.length - 3; k >= 0; k -= 3) {
      const arg = row[k + 1] + t * row[k + 2]
      v += row[k] * Math.cos(arg)
      if (differentiate) d -= row[k] * row[k + 2] * Math.sin(arg)
    }
    derivative = derivative * t + value + d
    value = value * t + v
  }
  return { value, derivative }
}

// IAU 1980. Each row gives the 5 Delaunay multipliers then two pairs of
// constant and linear coefficients, in units of 1/10000 arcsec.
function nutation(c: number) {
  const m = polynomial(c, [134.96298, 477198.867398, 0.0086972, 1 / 56250])
  const s = polynomial(c, [357.52772, 35999.05034, -0.0001603, -1 / 300000])
  const f = polynomial(c, [93.27191, 483202.017538, -0.0036825, 1 / 327270])
  const d = polynomial(c, [297.85036, 445267.11148, -0.0019142, 1 / 189474])
  const o = polynomial(c, [125.04452, -1934.136261, 0.0020708, 1 / 450000])
  let lon = 0,
    obl = 0
  for (const [a, b, g, h, i, p, q, r, u] of coefficients) {
    const arg = a * m + b * s + g * f + h * d + i * o
    lon += (p + q * c) * sin(arg)
    obl += (r + u * c) * cos(arg)
  }
  return { lon: lon / 36e6, obl: obl / 36e6 }
}

// Table 4.1, eqs. 4.45–48, in arcseconds. The fit is relative to the
// unshifted Julian day convention of the worked example. Adding TT−UTC
// independently would count the displacement a second time.
const fit = [
  [0.000576470783, 0, 2.746906040612, 0],
  [-0.516111904156, 0.966902481126, 0.065535781516, 0.065329241142],
  [-0.034705370391, 0.011731113591, 0.12883896062, 0.194860014411],
  [-0.024115430859, 0.001381039152, -0.001978850347, 0.011172090298],
  [-0.001197975947, -0.00095362612, -0.004263143754, 0.009373057851],
  [-0.000479588532, -0.000656405505, -0.000760031933, 0.000389528526],
]

export function ephemeris(instant: number): Sun {
  const jd = 2440587.5 + instant / DAY
  const t = (jd - 2451545) / 365250
  const c = t * 10
  const l = series(earth[0], t, true)
  const L = norm(l.value / DEG) + 180
  const B = series(earth[1], t).value / DEG
  const distance = series(earth[2], t).value
  const arg = L - 1.397 * c - 0.00031 * c * c
  const beta = -B + (0.03916 / 3600) * (cos(arg) - sin(arg))
  const n = nutation(c)
  // Remove general precession from the velocity for the fixed frame.
  const rate = l.derivative / (DEG * 365250) - 0.01397 / 365.25
  const lambda = L - 0.09033 / 3600 + n.lon - 0.005775518 * distance * rate
  const ob =
    polynomial(
      t / 10,
      [84381.448, -4680.93, -1.55, 1999.25, -51.38, -249.67, -39.05, 7.12, 27.87, 5.79, 2.45],
    ) /
      3600 +
    n.obl
  let ra = atan2(sin(lambda) * cos(ob) - tan(beta) * sin(ob), cos(lambda))
  let dec = asin(sin(beta) * cos(ob) + cos(beta) * sin(ob) * sin(lambda))
  const phase = (360 * jd) / 365.2421896698
  for (let i = 0; i < fit.length; i++) {
    const [a, b, r, s] = fit[i]
    dec += (a * cos(phase * i) + b * sin(phase * i)) / 3600
    ra += (r * cos(phase * i) + s * sin(phase * i)) / 3600
  }
  const mean = polynomial(t, [
    280.4664567,
    360007.6982779,
    0.03032028,
    1 / 49931,
    -1 / 15300,
    -1 / 2e6,
  ])
  return {
    ra: norm(ra),
    dec,
    distance,
    equation: 4 * wrap(mean - 0.0057183 - ra + n.lon * cos(ob)),
  }
}

// Four equally spaced samples, cubic interpolation. Keeping the ephemeris
// independent of location is important when solving for a moving observer.
const step = 6 * HOUR
const nodes = new Map<number, Sun>()
function sample(n: number) {
  let value = nodes.get(n)
  if (!value) {
    if (nodes.size > 2200) nodes.clear()
    value = ephemeris(n * step)
    nodes.set(n, value)
  }
  return value
}
export function sun(time: number): Sun {
  const n = Math.floor(time / step),
    x = time / step - n
  const p = sample(n - 1),
    q = sample(n),
    r = sample(n + 1),
    s = sample(n + 2)
  const a = (-x * (x - 1) * (x - 2)) / 6,
    b = ((x + 1) * (x - 1) * (x - 2)) / 2
  const c = (-(x + 1) * x * (x - 2)) / 2,
    d = ((x + 1) * x * (x - 1)) / 6
  return {
    ra: norm(q.ra + a * wrap(p.ra - q.ra) + c * wrap(r.ra - q.ra) + d * wrap(s.ra - q.ra)),
    dec: a * p.dec + b * q.dec + c * r.dec + d * s.dec,
    distance: a * p.distance + b * q.distance + c * r.distance + d * s.distance,
    equation: a * p.equation + b * q.equation + c * r.equation + d * s.equation,
  }
}

export function hourAngle(time: number, lon: number, body = sun(time)) {
  return wrap(((time % DAY) / DAY) * 360 - 180 + lon + body.equation / 4)
}

export function solarAltitude(lat: number, dec: number, angle: number) {
  return asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(angle))
}

export function solarPosition(time: number, { lat, lon }: Coordinate) {
  const body = sun(time)
  const angle = hourAngle(time, lon, body)
  return {
    ...body,
    angle,
    altitude: solarAltitude(lat, body.dec, angle),
    azimuth: norm(atan2(sin(angle), cos(angle) * sin(lat) - tan(body.dec) * cos(lat)) + 180),
  }
}

/** Upper/lower meridian passage nearest a supplied UTC instant. */
export function passage(near: number, lon: number, lower = false) {
  let t = near
  for (let i = 0; i < 6; i++) {
    const delta = wrap(hourAngle(t, lon) - (lower ? 180 : 0)) * 4 * MIN
    t -= delta
    if (Math.abs(delta) < 0.001 * SECOND) break
  }
  return t
}
