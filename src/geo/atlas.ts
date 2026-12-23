import GeoJSONVT from 'geojson-vt'
import { feature } from 'topojson-client'
import { binary, loadTerrain } from './terrain'
import { wrap } from '../astro/math'
import { getDirectory, type Directory } from './places'

let data: Promise<{ vector: GeoJSONVT; water: GeoJSONVT | null; places: Directory }> | null = null
export function mapData() {
  if (!data)
    data = Promise.all([
      fetch('./data/world.json').then((res) => res.json()),
      getDirectory(),
      binary('./data/water.bin')
        .then(
          (d) =>
            new GeoJSONVT(JSON.parse(new TextDecoder().decode(d)), {
              maxZoom: 12,
              tolerance: 2,
              indexMaxZoom: 4,
            }),
        )
        .catch(() => null),
      loadTerrain().catch(() => undefined),
    ])
      .then(([topology, places, water]) => {
        const countries = feature(topology, topology.objects.countries)
        // Some world-atlas rings cross from +180° to −180° in a single
        // vertex. Keep their edges local before clipping into wrapped tiles.
        const all = countries as unknown as GeoJSON.FeatureCollection<
          GeoJSON.MultiPolygon | GeoJSON.Polygon
        >
        for (const f of all.features) {
          if (f.properties?.name === 'Antarctica') continue
          const g = f.geometry
          const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
          for (const ring of rings)
            for (let i = 1; i < ring.length; i++) {
              const prev = ring[i - 1][0]
              const d = ring[i][0] - prev
              if (Math.abs(d) > 180) ring[i][0] = prev + wrap(d)
            }
        }
        const vector = new GeoJSONVT(countries, { maxZoom: 12, tolerance: 2, indexMaxZoom: 4 })
        return { vector, water, places }
      })
      .catch((e) => {
        data = null
        throw e
      })
  return data
}
