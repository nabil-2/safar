import { clamp, lerp, mod, type Coordinate } from '../astro/math'
import { destination } from './geometry'
import { installed } from '../mobile/platform'

/** Static binary assets use gzip independent of the web server's encoding. */
export async function binary(path: string): Promise<Uint8Array> {
  // The page can lose connectivity before its worker notices. Flag offline
  // reads so the worker won't try to fetch a missing optional history file.
  const localOnly = !installed && typeof navigator !== 'undefined' && navigator.onLine === false
  const res = await fetch(
    path,
    localOnly ? { cache: 'only-if-cached', mode: 'same-origin' } : undefined,
  )
  if (!res.ok) throw new Error('The offline data file could not be loaded.')
  const b = await res.arrayBuffer()
  if (new Uint8Array(b)[0] !== 31 || new Uint8Array(b)[1] !== 139) return new Uint8Array(b)
  const stream = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

const width = 7200,
  height = 3600
let grid: Uint8Array | undefined
let loading: Promise<void> | undefined
export function loadTerrain() {
  if (!loading) {
    loading = binary('./data/surface.bin')
      .then((bytes) => {
        if (bytes.length !== width * height)
          throw new Error('The global elevation grid is incomplete.')
        grid = bytes
      })
      .catch((error) => {
        loading = undefined
        throw error
      })
  }
  return loading
}
export const terrainReady = () => !!grid
export function elevation(point: Coordinate, data = grid) {
  if (!data) return 0
  const x = (point.lon + 180) * 20 - 0.5,
    y = clamp((90 - point.lat) * 20 - 0.5, 0, height - 1)
  const i = Math.floor(x),
    j = Math.floor(y)
  const z = (a: number, b: number) =>
    (data[Math.min(b, height - 1) * width + mod(a, width)] / 2.65) ** 2
  return Math.round(
    lerp(lerp(z(i, j), z(i + 1, j), x - i), lerp(z(i, j + 1), z(i + 1, j + 1), x - i), y - j),
  )
}

/** Estimate the reference elevation within the apparent horizon (eq. 4.77).
 * Iterate from the sea-level bound. The coarse DEM cannot model a skyline.
 */
export function horizon(
  site: Coordinate,
  altitude: number,
  ground: number,
  read: (p: Coordinate) => number = elevation,
) {
  const base = Math.min(ground, altitude)
  if (!grid && read === elevation) return base
  if (base <= 0) return base
  let low = 0
  for (let n = 0; n < 6; n++) {
    const radius = 3.83 * Math.sqrt(Math.max(0, altitude - low))
    if (radius < 0.1) return base
    const previous = low
    low = base
    for (const f of [0.15, 0.37, 0.65, 1]) {
      for (let angle = 0; angle < 360; angle += 22.5) {
        low = Math.min(low, read(destination(site, angle, radius * f)))
        if (low === 0) return 0
      }
    }
    if (Math.abs(previous - low) < 2) break
  }
  return low
}

function tileAddress({ lat, lon }: Coordinate, z: number) {
  const n = 2 ** z
  const x = mod(((lon + 180) / 360) * n, n)
  const y = clamp(
    ((1 - Math.asinh(Math.tan((clamp(lat, -85.05, 85.05) * Math.PI) / 180)) / Math.PI) / 2) * n,
    0,
    n - 1e-6,
  )
  return {
    id: z + '/' + Math.floor(x) + '/' + Math.floor(y),
    x: Math.floor((x % 1) * 256),
    y: Math.floor((y % 1) * 256),
  }
}
type Tile = Uint8ClampedArray
const loaded = new Map<string, Tile>()

async function terrarium(key: string, signal?: AbortSignal): Promise<Tile> {
  const existing = loaded.get(key)
  if (existing) return existing
  const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + key + '.png'
  const response = await fetch(url, { signal: timeout(12000, signal) })
  if (!response.ok) throw new Error('Terrain tile unavailable')
  const raster = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(raster, 0, 0)
  raster.close()
  const data = ctx.getImageData(0, 0, 256, 256).data
  if (loaded.size > 64) loaded.delete(loaded.keys().next().value!)
  loaded.set(key, data)
  return data
}

export function timeout(ms: number, outer?: AbortSignal) {
  if (!outer) return AbortSignal.timeout(ms)
  if (typeof AbortSignal.any === 'function')
    return AbortSignal.any([outer, AbortSignal.timeout(ms)])
  const c = new AbortController()
  if (outer.aborted) c.abort()
  else outer.addEventListener('abort', () => c.abort(), { once: true })
  const id = setTimeout(() => c.abort(), ms)
  c.signal.addEventListener('abort', () => clearTimeout(id), { once: true })
  return c.signal
}

/** Use the finest zoom within a bounded number of on-demand terrain requests. */
export async function detailedTerrain(points: Coordinate[], signal?: AbortSignal, limit = 28) {
  let z = 12
  const idsAt = (z: number) =>
    new Set(points.filter((p) => Math.abs(p.lat) < 85.05).map((p) => tileAddress(p, z).id))
  let ids = idsAt(z)
  while (ids.size > limit && z > 2) ids = idsAt(--z)
  const todo = [...ids]
  const tiles = new Map<string, Tile>()
  async function load() {
    while (todo.length) {
      if (signal?.aborted) throw new Error('Cancelled')
      const id = todo.pop()!
      try {
        tiles.set(id, await terrarium(id, signal))
      } catch {
        if (signal?.aborted) throw new Error('Cancelled')
      }
    }
  }
  await Promise.all([load(), load(), load(), load()])
  const read = (point: Coordinate): number => {
    if (Math.abs(point.lat) >= 85.05) return elevation(point)
    const { id, x, y } = tileAddress(point, z)
    const tile = tiles.get(id)
    if (!tile) return elevation(point)
    const i = 4 * (256 * y + x)
    const val = tile[i] * 256 + tile[i + 1] + tile[i + 2] / 256 - 32768
    return val < -500 || val > 8900 ? elevation(point) : Math.round(val)
  }
  return { read, zoom: z, complete: ids.size > 0 && tiles.size === ids.size, count: tiles.size }
}
