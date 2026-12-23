import L from 'leaflet'
import { clamp, wrap } from '../astro/math'
import { mapData } from '../geo/atlas'
import { inversePolar, mercatorLat, polarGrid, projectPolar, type Sheet } from '../geo/projection'
import { elevation, terrainReady } from '../geo/terrain'
import type { Directory } from '../geo/places'

function relief(coords: L.Coords, ctx: CanvasRenderingContext2D, dark: boolean, sheet: Sheet) {
  const size = coords.z > 3 ? 96 : 64
  const shade = document.createElement('canvas')
  shade.width = shade.height = size
  const model = shade.getContext('2d')!
  const raster = model.createImageData(size, size)
  const { data } = raster
  const n = 2 ** coords.z
  const v = (x: number, y: number) => {
    const fy = (coords.y + y / size) / n,
      lon = (360 * (coords.x + x / size)) / n - 180
    const p = sheet ? inversePolar(sheet, lon, 360 * (fy - 0.5)) : { lat: mercatorLat(fy), lon }
    return p ? elevation(p) : 0
  }
  const last = new Float32Array(size)
  for (let x = 0; x < size; x++) last[x] = v(x, -1)
  for (let y = 0; y < size; y++) {
    let left = v(-1, y)
    for (let x = 0; x < size; x++) {
      const i = 4 * (x + y * size)
      const h = v(x, y)
      const slope = h - (left + last[x]) / 2
      last[x] = left = h
      if (h === 0) continue
      const relief = clamp(slope / 500, -1, 1)
      const level = Math.min(1, Math.sqrt(h / 2500))
      const mix = level * 0.48 + 0.36 * relief
      if (dark) {
        data[i] = 62 + 40 * mix
        data[i + 1] = 105 + 20 * mix
        data[i + 2] = 98 + 15 * mix
      } else {
        data[i] = 161 - 70 * mix
        data[i + 1] = 191 - 30 * mix
        data[i + 2] = 166 - 65 * mix
      }
      data[i + 3] = clamp(35 + 110 * mix, 3, 155)
    }
  }
  model.putImageData(raster, 0, 0)
  ctx.drawImage(shade, 0, 0, 256, 256)
}

export class OfflineMap extends L.GridLayer {
  constructor(
    options: L.GridLayerOptions,
    private sheet: Sheet,
  ) {
    super(options)
  }
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement('canvas'),
      s = 256
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.height = canvas.width = s * ratio
    const ctx = canvas.getContext('2d')!
    ctx.scale(ratio, ratio)
    const dark = document.documentElement.dataset.theme === 'night'
    ctx.fillStyle = dark ? '#193844' : '#d5e7eb'
    ctx.fillRect(0, 0, s, s)
    mapData(this.sheet)
      .then(({ vector, water }) => {
        const z = coords.z
        const tile = vector.getTile(z, coords.x, coords.y)
        ctx.fillStyle = dark ? '#34524e' : '#f4f1e5'
        ctx.strokeStyle = dark ? '#55716c' : '#b4c1b6'
        ctx.lineWidth = 0.85
        for (const shape of tile?.features ?? []) {
          if (shape.type !== 3) continue
          ctx.beginPath()
          for (const ring of shape.geometry) {
            ring.forEach(([x, y], i) => {
              if (!i) ctx.moveTo(x / 16, y / 16)
              else ctx.lineTo(x / 16, y / 16)
            })
            ctx.closePath()
          }
          ctx.fill('evenodd')
          ctx.stroke()
        }
        if (terrainReady() && tile) relief(coords, ctx, dark, this.sheet)
        const hydro = water?.getTile(z, coords.x, coords.y)
        ctx.fillStyle = dark ? '#1a3945' : '#c3dfe7'
        ctx.strokeStyle = dark ? '#285166' : '#b7d6de'
        for (const shape of hydro?.features ?? []) {
          const min = Number(shape.tags?.z ?? 0)
          if (min > z + 0.5 || shape.type === 1) continue
          ctx.lineWidth = clamp((z - min) * 0.21, 0.45, 1.35)
          ctx.beginPath()
          for (const part of shape.geometry) {
            part.forEach(([x, y], i) => {
              if (!i) ctx.moveTo(x / 16, y / 16)
              else ctx.lineTo(x / 16, y / 16)
            })
            if (shape.type === 3) ctx.closePath()
          }
          if (shape.type === 3) ctx.fill('evenodd')
          ctx.stroke()
        }
        if (this.sheet) {
          const scale = 256 * 2 ** z
          polarGrid(ctx, scale / 2 - 256 * coords.x, scale / 2 - 256 * coords.y, scale, dark)
        }
        done(undefined, canvas)
      })
      .catch(() => done(undefined, canvas))
    return canvas
  }
}

/** Draw labels once per viewport to keep a name intact across tile edges. */
export function cityLabels(map: L.Map, sheet: Sheet) {
  const canvas = document.createElement('canvas')
  canvas.className = 'leaflet-zoom-hide'
  canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:240'
  map.getPanes().mapPane.appendChild(canvas)
  let dir: Directory | undefined,
    scheduled = 0,
    ended = false
  const draw = () => {
    scheduled = 0
    if (!dir || ended) return
    const { x: w, y: h } = map.getSize()
    if (!w || !h) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]))
    canvas.width = w * ratio
    canvas.height = h * ratio
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    const ctx = canvas.getContext('2d')!
    ctx.scale(ratio, ratio)
    const dark = document.documentElement.dataset.theme === 'night'
    const z = map.getZoom(),
      mid = map.getCenter().lng
    const limit =
      z < 2
        ? 55
        : z < 3
          ? 140
          : z < 4
            ? 420
            : z < 5
              ? 900
              : z < 6
                ? 1900
                : z < 7
                  ? 4400
                  : z < 8
                    ? 9000
                    : dir.cities.length
    const occupied: [number, number, number][] = []
    const bounds = map.getBounds()
    ctx.font = '500 12px "DM Sans Variable",sans-serif'
    ctx.lineWidth = 3.2
    ctx.strokeStyle = dark ? '#293e3d' : '#f2f3e8'
    ctx.fillStyle = dark ? '#c5d6d3' : '#556e66'
    map.eachLayer((l) => {
      if (!(l instanceof L.Marker)) return
      const { x, y } = map.latLngToContainerPoint(l.getLatLng())
      occupied.push([x - 25, y, x + 25])
    })
    if (sheet) {
      const { x, y } = map.latLngToContainerPoint([0, 0])
      const name = sheet > 0 ? 'North Pole' : 'South Pole'
      const width = ctx.measureText(name).width
      if (
        x > width / 2 &&
        x < w - width / 2 &&
        y > 32 &&
        y < h - 16 &&
        !occupied.some(
          ([a, b, c]) => x + width / 2 >= a && x - width / 2 <= c && Math.abs(y - 19 - b) < 23,
        )
      ) {
        ctx.strokeText(name, x - width / 2, y - 14)
        ctx.fillText(name, x - width / 2, y - 14)
        occupied.push([x - width / 2, y - 14, x + width / 2])
      }
    }
    for (let i = 0; i < Math.min(limit, dir.cities.length); i++) {
      const c = dir.cities[i]
      const p = sheet ? projectPolar(sheet, c.lat, c.lon) : c
      if (p.lat > bounds.getNorth() || p.lat < bounds.getSouth()) continue
      const lon = sheet ? p.lon : mid + wrap(p.lon - mid)
      if (lon < bounds.getWest() || lon > bounds.getEast()) continue
      const { x, y } = map.latLngToContainerPoint([p.lat, lon])
      const end = x + 4 + ctx.measureText(c.name).width
      if (
        x < 8 ||
        end > w - 8 ||
        y < 11 ||
        y > h - 15 ||
        (x > w - 180 && y < 55) ||
        (x > w - 65 && y > h - 109)
      )
        continue
      if (
        occupied.some(
          ([u, v, f]) => x < f + 18 && end > u - 18 && Math.abs(y - v) < (z < 5 ? 31 : 25),
        )
      )
        continue
      occupied.push([x, y, end])
      ctx.beginPath()
      ctx.arc(x, y, 1.8, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeText(c.name, x + 4, y + 4)
      ctx.fillText(c.name, x + 4, y + 4)
    }
  }
  const paint = () => {
    if (!scheduled && !ended) scheduled = requestAnimationFrame(draw)
  }
  void mapData(sheet)
    .then(({ places }) => {
      dir = places
      paint()
    })
    .catch(() => {})
  map.on('moveend resize layeradd layerremove', paint)
  const observer = new MutationObserver(paint)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => {
    ended = true
    observer.disconnect()
    cancelAnimationFrame(scheduled)
    map.off('moveend resize layeradd layerremove', paint)
    canvas.remove()
  }
}
