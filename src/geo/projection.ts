import { atan2, cos, DEG, sin, wrap, type Coordinate } from '../astro/math'

/** 0 for Web Mercator, ±1 for polar azimuthal equidistant centred at the
 * corresponding pole. The latter is a disc with radius 180 degrees. */
export type Sheet = 0 | 1 | -1

export function mapSheet(paths: readonly (readonly Coordinate[])[]): Sheet {
  let extreme = 0
  for (const path of paths) {
    for (const p of path) {
      if (Math.abs(p.lat) > Math.abs(extreme)) extreme = p.lat
    }
  }
  return Math.abs(extreme) < 80 ? 0 : extreme > 0 ? 1 : -1
}

/** Tile coordinates, fractional down from the north edge. */
export const mercatorY = (lat: number) => 0.5 - Math.asinh(Math.tan(lat * DEG)) / (2 * Math.PI)
export const mercatorLat = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / DEG

/** Express projected coordinates in the same pseudo-latitude and longitude
 * as the existing Leaflet renderer and geojson-vt. Never pass these display
 * coordinates into any solar, elevation or route computation. */
export function projectPolar(sheet: 1 | -1, lat: number, lon: number): Coordinate {
  const radius = 90 - sheet * lat
  return {
    lat: mercatorLat(0.5 + (sheet * radius * cos(lon)) / 360),
    lon: radius * sin(lon),
  }
}
/** Inverse on the tile plane in units of 1/360 world width. */
export function inversePolar(sheet: 1 | -1, x: number, y: number): Coordinate | null {
  const radius = Math.hypot(x, y)
  if (radius > 180 + 1e-8) return null
  return {
    lat: sheet * (90 - Math.min(180, radius)),
    lon: radius < 1e-10 ? 0 : wrap(atan2(x, sheet * y)),
  }
}

export function geographic(sheet: Sheet, lat: number, lon: number) {
  return sheet ? inversePolar(sheet, lon, 360 * (mercatorY(lat) - 0.5)) : { lat, lon: wrap(lon) }
}

/** Draw the latitude and longitude grid on both the interactive tiles and
 * the high-resolution map embedded in a downloaded itinerary. */
export function polarGrid(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  dark: boolean,
) {
  ctx.save()
  ctx.strokeStyle = dark ? '#bbdcda40' : '#3e696839'
  ctx.lineWidth = 0.85
  const gap = scale >= 16000 ? 1 : scale >= 3500 ? 5 : scale >= 1200 ? 10 : 15
  const limit = scale / 2
  // Only draw lines that can reach the current canvas. This matters when
  // zooming in to a small fraction of a parallel near the pole.
  const transform = ctx.getTransform()
  const w = ctx.canvas.width / transform.a,
    h = ctx.canvas.height / transform.d
  const centre = Math.hypot(w / 2 - cx, h / 2 - cy)
  const margin = Math.hypot(w, h) / 2 + 1
  ctx.beginPath()
  for (let degrees = gap; degrees <= 180; degrees += gap) {
    const radius = (degrees * scale) / 360
    if (Math.abs(radius - centre) > margin) continue
    ctx.moveTo(cx + radius, cy)
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  }
  const increment = scale >= 65000 ? 5 : scale >= 16000 ? 10 : scale >= 3500 ? 15 : 30
  for (let degrees = 0; degrees < 360; degrees += increment) {
    const dx = sin(degrees),
      dy = cos(degrees)
    const length = (w / 2 - cx) * dx + (h / 2 - cy) * dy
    if (length < -margin || length > limit + margin) continue
    ctx.moveTo(cx + Math.max(0, length - margin) * dx, cy + Math.max(0, length - margin) * dy)
    ctx.lineTo(
      cx + Math.min(limit, length + margin) * dx,
      cy + Math.min(limit, length + margin) * dy,
    )
  }
  ctx.stroke()
  ctx.restore()
}
