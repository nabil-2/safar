import GeoJSONVT from 'geojson-vt'
import { feature } from 'topojson-client'
import { binary, loadTerrain } from './terrain'
import { wrap } from '../astro/math'
import { getDirectory, type Directory } from './places'
import { projectPolar, type Sheet } from './projection'

interface Atlas {
  vector: GeoJSONVT
  water: GeoJSONVT | null
  places: Directory
}

type World = GeoJSON.FeatureCollection<
  GeoJSON.MultiPolygon | GeoJSON.Polygon | GeoJSON.MultiLineString
>
const options = { maxZoom: 12, tolerance: 2, indexMaxZoom: 4 }
function tiles(all: World, sheet: Sheet) {
  for (const f of all.features) {
    const g = f.geometry
    const rings = g.type === 'MultiPolygon' ? g.coordinates.flat() : g.coordinates
    for (const ring of rings) {
      // Natural Earth describes Antarctica with an outer ring around
      // 89.999° S and the coastline as its hole. Leave both intact in
      // polar views. In Mercator the outer ring becomes a line, so close
      // the continent under its coastline at the lower edge of the map.
      if (
        f.properties?.name === 'Antarctica' &&
        !sheet &&
        ring[0][0] === -180 &&
        ring.at(-2)![0] > 170
      ) {
        ring.pop()
        ring.push([180, ring[0][1]], [180, -90], [-180, -90], [...ring[0]])
      }
      if (sheet) {
        // Replace rather than mutate, since polygons can share vertices.
        for (let i = 0; i < ring.length; i++) {
          const pt = projectPolar(sheet, ring[i][1], ring[i][0])
          ring[i] = [pt.lon, pt.lat]
        }
      } else if (f.properties?.name !== 'Antarctica') {
        for (let i = 1; i < ring.length; i++) {
          const prev = ring[i - 1][0],
            delta = ring[i][0] - prev
          if (Math.abs(delta) > 180) ring[i] = [prev + wrap(delta), ring[i][1]]
        }
      }
    }
  }
  return new GeoJSONVT(all, options)
}

// Keep the ordinary map and at most one polar atlas resident.
const data = new Map<Sheet, Promise<Atlas>>()
export function mapData(sheet: Sheet = 0) {
  const cached = data.get(sheet)
  if (cached) return cached
  if (sheet) data.delete(sheet > 0 ? -1 : 1)
  const pending = Promise.all([
    fetch('./data/world.json').then((res) => res.json()),
    getDirectory(),
    binary('./data/water.bin')
      .then((d) => tiles(JSON.parse(new TextDecoder().decode(d)), sheet))
      .catch(() => null),
    loadTerrain().catch(() => undefined),
  ])
    .then(([topology, places, water]) => {
      const countries = feature(topology, topology.objects.countries) as unknown as World
      return { vector: tiles(countries, sheet), water, places }
    })
    .catch((e) => {
      data.delete(sheet)
      throw e
    })
  data.set(sheet, pending)
  return pending
}
