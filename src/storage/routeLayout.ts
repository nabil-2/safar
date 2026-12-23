import { clamp, lerp, wrap } from '../astro/math'
import { mapSheet, mercatorY, projectPolar } from '../geo/projection'
import type { TrackPoint } from '../travel/types'

/** One projection for the exported map, its marker and the offline picker.
 * Keep longitude continuous when crossing the date line, even on a trip
 * that goes around the world more than once. */
export function routeLayout(paths: TrackPoint[][]) {
  const sheet = mapSheet(paths)
  const w = 1400,
    h = 500
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  let lon = paths[0][0].lon
  const legs = paths.map((path) =>
    path.map((p) => {
      const v = sheet ? projectPolar(sheet, p.lat, p.lon) : p
      lon = sheet ? v.lon : lon + wrap(v.lon - lon)
      const x = (lon + 180) / 360,
        y = mercatorY(clamp(v.lat, -85.05113, 85.05113))
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      return { x, y, gap: p.gap, t: p.t }
    }),
  )
  const scale = Math.min(3000000, (w - 160) / (right - left), (h - 120) / (bottom - top))
  const ox = w / 2 - ((left + right) * scale) / 2,
    oy = h / 2 - ((top + bottom) * scale) / 2
  function locate(index: number, p: TrackPoint) {
    const path = legs[index]
    let low = 0,
      high = path.length - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (path[mid].t < p.t) low = mid + 1
      else high = mid
    }
    const pt = sheet ? projectPolar(sheet, p.lat, p.lon) : p
    const x = (pt.lon + 180) / 360
    const worldX = sheet ? x : x + Math.round(path[low].x - x)
    return { x: ox + worldX * scale, y: oy + mercatorY(pt.lat) * scale }
  }
  /** Interpolate within the nearest segment drawn on the canvas. When
   * the traveller has retraced a path, prefer the closer time. */
  function nearest(x: number, y: number, current: number) {
    let time = current
    let best = Infinity
    for (const path of legs) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i]
        const dx = (b.x - a.x) * scale,
          dy = (b.y - a.y) * scale
        const u = x - (ox + a.x * scale),
          v = y - (oy + a.y * scale)
        const length = dx * dx + dy * dy
        const f = length
          ? clamp((u * dx + v * dy) / length, 0, 1)
          : clamp((current - a.t) / (b.t - a.t), 0, 1)
        const distance = Math.hypot(u - dx * f, v - dy * f)
        const t = lerp(a.t, b.t, f)
        if (
          distance < best - 1e-6 ||
          (Math.abs(distance - best) < 1e-6 && Math.abs(t - current) < Math.abs(time - current))
        ) {
          best = distance
          time = t
        }
      }
    }
    return time
  }
  return { sheet, w, h, legs, scale, ox, oy, locate, nearest }
}
