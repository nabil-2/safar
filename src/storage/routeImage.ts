import { clamp, wrap } from '../astro/math'
import { mapData } from '../geo/atlas'
import { primaryEvent } from '../travel/presentation'
import type { Journey } from '../travel/types'

/** Render the Natural Earth tiles into the portable file. No external
 * imagery is needed and the canvas never contains online map tiles. */
export async function routeImage(j: Journey) {
  const { vector } = await mapData()
  const canvas = document.createElement('canvas')
  const w = 1400,
    h = 500
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#d5e7eb'
  ctx.fillRect(0, 0, w, h)
  const project = (lat: number) =>
    0.5 - Math.asinh(Math.tan((clamp(lat, -85.05, 85.05) * Math.PI) / 180)) / (2 * Math.PI)
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  let lon = j.legs[0].from.lon
  const legs = j.legs.map((l) =>
    l.points.map((p) => {
      lon += wrap(p.lon - lon)
      const x = (lon + 180) / 360,
        y = project(p.lat)
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      return { x, y, gap: p.gap }
    }),
  )
  const scale = Math.min(3000000, (w - 160) / (right - left), (h - 120) / (bottom - top))
  const z = clamp(Math.round(Math.log2(scale / 480)), 0, 11)
  const count = 2 ** z
  const ox = w / 2 - ((left + right) * scale) / 2,
    oy = h / 2 - ((top + bottom) * scale) / 2
  const tile = scale / count
  ctx.lineWidth = 1
  ctx.strokeStyle = '#acbdb2'
  ctx.fillStyle = '#f8f6e9'
  for (let col = Math.floor(-ox / tile); col < Math.ceil((w - ox) / tile); col++) {
    for (
      let row = Math.max(0, Math.floor(-oy / tile));
      row < Math.min(count, Math.ceil((h - oy) / tile));
      row++
    ) {
      const data = vector.getTile(z, col, row)
      for (const shape of data?.features ?? []) {
        if (shape.type !== 3) continue
        ctx.beginPath()
        for (const ring of shape.geometry) {
          ring.forEach(([u, v], i) => {
            const x = ox + tile * (col + u / 4096),
              y = oy + tile * (row + v / 4096)
            if (!i) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          })
          ctx.closePath()
        }
        ctx.fill('evenodd')
        ctx.stroke()
      }
    }
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = '#087364'
  for (const path of legs) {
    let gap = false
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(ox + path[0].x * scale, oy + path[0].y * scale)
    path.slice(1).forEach((p, i) => {
      if (gap !== !!p.gap) {
        ctx.stroke()
        ctx.beginPath()
        gap = !!p.gap
        ctx.setLineDash(gap ? [8, 12] : [])
        ctx.moveTo(ox + path[i].x * scale, oy + path[i].y * scale)
      }
      ctx.lineTo(ox + p.x * scale, oy + p.y * scale)
    })
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  const dot = (x: number, y: number, color: string, size: number) => {
    ctx.beginPath()
    ctx.arc(ox + x * scale, oy + y * scale, size, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.stroke()
  }
  for (const e of j.events.filter((e) => primaryEvent(e.key))) {
    const path = legs[e.leg]
    const x = (e.point.lon + 180) / 360
    dot(x + Math.round(path[Math.floor(path.length / 2)].x - x), project(e.point.lat), '#ecaa33', 9)
  }
  for (const path of legs) {
    for (const p of [path[0], path.at(-1)!]) dot(p.x, p.y, '#036055', 12)
  }
  return canvas.toDataURL('image/png')
}
