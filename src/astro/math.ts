/** Angles in degrees, distances in metres and instants in Unix milliseconds. */
export const DEG = Math.PI / 180
export const SECOND = 1_000
export const MIN = 60 * SECOND
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR
export const sin = (v: number) => Math.sin(v * DEG)
export const cos = (v: number) => Math.cos(v * DEG)
export const tan = (v: number) => Math.tan(v * DEG)
export const atan2 = (y: number, x: number) => Math.atan2(y, x) / DEG
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const asin = (x: number) => Math.asin(clamp(x, -1, 1)) / DEG
export const acos = (x: number) => Math.acos(clamp(x, -1, 1)) / DEG
export const mod = (x: number, n: number) => ((x % n) + n) % n
export const wrap = (x: number) => mod(x + 180, 360) - 180
export const norm = (x: number) => mod(x, 360)
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f

export interface Coordinate {
  lat: number
  lon: number
}
export interface Observer extends Coordinate {
  /** Observer height above mean sea level. */
  altitude: number
  /** Effective surrounding horizon, in metres above mean sea level. */
  horizon: number
}

/** Bracketed solve with either orientation of the zero crossing. */
export function bisect(f: (t: number) => number, left: number, right: number, tolerance = 0.1) {
  const fa = f(left),
    fb = f(right)
  if (fa === 0) return left
  if (fb === 0) return right
  if (!(fa * fb < 0)) throw new RangeError('The interval does not bracket a crossing.')
  for (let i = 0; i < 55 && right - left > tolerance; i++) {
    const mid = (left + right) / 2
    const y = f(mid)
    if (y === 0) return mid
    if (y > 0 === fa > 0) left = mid
    else right = mid
  }
  return (left + right) / 2
}
