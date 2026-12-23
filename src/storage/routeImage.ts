import { clamp } from '../astro/math'
import { mapData } from '../geo/atlas'
import { polarGrid } from '../geo/projection'
import { routeLayout } from './routeLayout'
import { primaryEvent } from '../travel/presentation'
import type { Journey } from '../travel/types'

// Printing and HTML export use an identical map, independent of the current
// zoom, theme or viewport. Let the browser reclaim it with its itinerary.
const previews = new WeakMap<Journey, Promise<string>>()
export function routeImage(j: Journey) {
  const cached = previews.get(j)
  if (cached) return cached
  const result = drawRoute(j).catch((error) => {
    previews.delete(j)
    throw error
  })
  previews.set(j, result)
  return result
}

/** Render the Natural Earth tiles into the portable file. No external
 * imagery is needed and the canvas never contains online map tiles. */
async function drawRoute(j: Journey) {
  const { w, h, sheet, legs, scale, ox, oy, locate } = routeLayout(j.legs.map((l) => l.points))
  const { vector } = await mapData(sheet)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#d5e7eb'
  ctx.fillRect(0, 0, w, h)
  const z = clamp(Math.round(Math.log2(scale / 480)), 0, 11)
  const count = 2 ** z
  const tile = scale / count
  ctx.lineWidth = 1
  ctx.strokeStyle = '#acbdb2'
  ctx.fillStyle = '#f8f6e9'
  for (let col = Math.floor(-ox / tile); col < Math.ceil((w - ox) / tile); col++) {
    if (sheet && (col < 0 || col >= count)) continue
    for (
      let row = Math.max(0, Math.floor(-oy / tile));
      row < Math.min(count, Math.ceil((h - oy) / tile));
      row++
    ) {
      const data = vector.getTile(z, col, row)
      // Vector tiles overlap in a small clipping buffer. Contain its edges
      // so they do not appear as borders on the portable map.
      ctx.save()
      ctx.beginPath()
      ctx.rect(ox + tile * col - 0.5, oy + tile * row - 0.5, tile + 1, tile + 1)
      ctx.clip()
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
      ctx.restore()
    }
  }
  if (sheet) {
    polarGrid(ctx, ox + scale / 2, oy + scale / 2, scale, false)
    ctx.fillStyle = '#294846'
    ctx.font = '600 23px sans-serif'
    ctx.fillText((sheet === 1 ? 'North' : 'South') + ' polar view', 22, 37)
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
    ctx.arc(x, y, size, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.stroke()
  }
  for (const e of j.events.filter((e) => primaryEvent(e.key))) {
    const p = locate(e.leg, e.point)
    dot(p.x, p.y, '#ecaa33', 9)
  }
  for (const path of legs) {
    for (const p of [path[0], path.at(-1)!]) dot(ox + p.x * scale, oy + p.y * scale, '#036055', 12)
  }
  return canvas.toDataURL('image/png')
}
