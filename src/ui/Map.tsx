import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Layers, Maximize, Navigation } from 'lucide-react'
import { clamp, wrap, type Coordinate } from '../astro/math'
import { names } from '../astro/rules'
import { cityLabels, OfflineMap } from './MapLayers'
import { shortName } from '../travel/path'
import type { Leg, Crossing, Place, TrackPoint } from '../travel/types'
import { useOnline } from './common'
import 'leaflet/dist/leaflet.css'

function icon(text: string, className: string) {
  const node = document.createElement('span')
  node.textContent = text
  return L.divIcon({ className, html: node, iconSize: [26, 26], iconAnchor: [13, 13] })
}
function label(name: string) {
  const span = document.createElement('span')
  span.textContent = name
  return span
}
const atLon = (p: Coordinate, lon: number) =>
  L.latLng(clamp(p.lat, -85.05, 85.05), lon + wrap(p.lon - lon))

/** Find the closest point on a polyline in projected coordinates. */
function seek(map: L.Map, path: L.LatLng[], points: TrackPoint[], click: L.LatLng) {
  const p = map.latLngToLayerPoint(click)
  let best = Infinity,
    time = points[0].t
  let a = map.latLngToLayerPoint(path[0])
  for (let i = 1; i < path.length; i++) {
    const b = map.latLngToLayerPoint(path[i])
    const x = b.x - a.x,
      y = b.y - a.y
    const f = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1), 0, 1)
    const err = (p.x - a.x - f * x) ** 2 + (p.y - a.y - f * y) ** 2
    if (err < best) {
      best = err
      time = points[i - 1].t + (points[i].t - points[i - 1].t) * f
    }
    a = b
  }
  return time
}

interface MapProps {
  legs?: Leg[]
  pins?: Place[]
  events?: Crossing[]
  current?: TrackPoint
  onSeek?: (time: number) => void
  onPin?: (point: Coordinate) => void
  center?: Coordinate
  initialZoom?: number
  className?: string
  streetDefault?: boolean
}
const emptyLegs: Leg[] = [],
  emptyEvents: Crossing[] = [],
  emptyPins: Place[] = []
export default function RouteMap({
  legs = emptyLegs,
  pins = emptyPins,
  events = emptyEvents,
  current,
  onSeek,
  onPin,
  center,
  initialZoom,
  className = '',
  streetDefault = false,
}: MapProps) {
  const node = useRef<HTMLDivElement>(null)
  const handle = useRef<L.Map | null>(null)
  const cursor = useRef<L.Marker | null>(null)
  const focus = useRef(() => {})
  const callbacks = useRef({ onSeek, onPin })
  callbacks.current = { onSeek, onPin }
  const [detail, setDetail] = useState(streetDefault)
  const online = useOnline()
  const streets = detail && online
  const lines = useRef<{ leg: Leg; pts: L.LatLng[] }[]>([])
  useEffect(() => {
    const map = L.map(node.current!, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      worldCopyJump: false,
      preferCanvas: true,
      zoomSnap: 0.25,
      minZoom: 0,
      maxZoom: 18,
    }).setView([35, 18], 2)
    handle.current = map
    const land = new OfflineMap({ maxNativeZoom: 10, maxZoom: 18, keepBuffer: 1 }).addTo(map)
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    map.on('click', (e) =>
      callbacks.current.onPin?.({ lat: e.latlng.lat, lon: wrap(e.latlng.lng) }),
    )
    const obs = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
      if (map.getContainer().offsetWidth) focus.current()
    })
    obs.observe(node.current!)
    const mutation = new MutationObserver(() => land.redraw())
    mutation.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => {
      obs.disconnect()
      mutation.disconnect()
      map.remove()
      handle.current = null
      cursor.current = null
    }
  }, [])

  useEffect(() => {
    const map = handle.current!
    if (!streets) return cityLabels(map)
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      keepBuffer: 1,
      zIndex: 2,
      updateWhenIdle: true,
    })
    layer.on('tileerror', () => {
      setDetail(false)
    })
    layer.addTo(map)
    return () => {
      layer.remove()
    }
  }, [streets])

  useEffect(() => {
    const map = handle.current!,
      overlay = L.layerGroup().addTo(map)
    const bounds = L.latLngBounds([])
    let lon = legs[0]?.from.lon ?? pins[0]?.lon ?? center?.lon ?? 0
    lines.current = []
    const marker = (p: Place, v: L.LatLng, i: number) => {
      const name = p.code || (i < 26 ? String.fromCharCode(i + 65) : String(i + 1))
      const marker = L.marker(v, {
        icon: icon(name, 'route-pin' + (p.code ? ' air' : '')),
        title: p.name,
        keyboard: true,
        zIndexOffset: 300,
      })
        .bindTooltip(label(shortName(p)), { direction: 'top', offset: [0, -12] })
        .addTo(overlay)
      bounds.extend(v)
      return marker
    }
    let legNo = 0
    for (const leg of legs) {
      const pts = leg.points.map((p) => {
        const pt = atLon(p, lon)
        lon = pt.lng
        bounds.extend(pt)
        return pt
      })
      lines.current.push({ leg, pts })
      if (leg.mode === 'layover') continue
      L.polyline(pts, { color: 'white', weight: 7, opacity: 0.93, interactive: false }).addTo(
        overlay,
      )
      const hit = L.polyline(pts, {
        color: '#066b61',
        weight: 4,
        opacity: 1,
        interactive: false,
      }).addTo(overlay)
      if (leg.points.some((p) => p.gap)) {
        hit.setStyle({ opacity: 0.14 })
        let start = 0
        for (let i = 2; i <= pts.length; i++) {
          if (i === pts.length || leg.points[i].gap !== leg.points[i - 1].gap) {
            L.polyline(pts.slice(start, i), {
              interactive: false,
              color: '#07685e',
              weight: 4,
              dashArray: leg.points[i - 1].gap ? '4 8' : undefined,
            }).addTo(overlay)
            start = i - 1
          }
        }
      }
      if (callbacks.current.onSeek) {
        L.polyline(pts, { weight: 24, opacity: 0.001, bubblingMouseEvents: false })
          .on('click', (e) => callbacks.current.onSeek?.(seek(map, pts, leg.points, e.latlng)))
          .addTo(overlay)
      }
      if (!legNo)
        marker(leg.from, pts[0], legNo).on('click', () =>
          callbacks.current.onSeek?.(leg.points[0].t),
        )
      marker(leg.to, pts.at(-1)!, ++legNo).on('click', () =>
        callbacks.current.onSeek?.(leg.points.at(-1)!.t),
      )
    }
    pins.forEach((p, i) => {
      const v = atLon(p, lon)
      lon = v.lng
      marker(p, v, legNo + i)
    })
    for (const e of events) {
      const row = lines.current[e.leg]
      if (!row) continue
      const k = row.leg.points.findIndex((p) => p.t >= e.t)
      const pt = atLon(e.point, (row.pts[k] ?? row.pts.at(-1)!).lng)
      L.marker(pt, { icon: icon('', 'event-pin'), title: names[e.key], keyboard: true })
        .bindTooltip(label(names[e.key]), { direction: 'top', offset: [0, -5] })
        .on('click', () => callbacks.current.onSeek?.(e.t))
        .addTo(overlay)
    }
    focus.current = () => {
      if (
        bounds.isValid() &&
        (bounds.getNorth() !== bounds.getSouth() || bounds.getEast() !== bounds.getWest())
      )
        map.fitBounds(bounds, {
          paddingTopLeft: [38, 48],
          paddingBottomRight: [map.getSize().x < 420 ? 62 : 58, 39],
          maxZoom: 15,
          animate: false,
        })
      else if (bounds.isValid() || center)
        map.setView(bounds.isValid() ? bounds.getCenter() : atLon(center!, lon), initialZoom ?? 8, {
          animate: false,
        })
      else map.setView([30, 15], 2, { animate: false })
    }
    focus.current()
    return () => {
      overlay.remove()
    }
  }, [legs, pins, initialZoom, events, center])

  useEffect(() => {
    const map = handle.current!
    if (!current) {
      cursor.current?.remove()
      cursor.current = null
      return
    }
    const row = lines.current.find((r) => r.leg.points.at(-1)!.t >= current.t)
    const mid = row?.pts[row.leg.points.findIndex((p) => p.t >= current.t)]
    const ll = atLon(current, mid?.lng ?? map.getCenter().lng)
    const endpoint =
      !!row && (current.t === row.leg.points[0].t || current.t === row.leg.points.at(-1)?.t)
    const className = endpoint ? 'now-pin endpoint' : 'now-pin'
    if (!cursor.current)
      cursor.current = L.marker(ll, {
        icon: icon('', className),
        interactive: false,
        zIndexOffset: 1000,
      }).addTo(map)
    else {
      cursor.current.setLatLng(ll)
      if (cursor.current.options.icon?.options.className !== className)
        cursor.current.setIcon(icon('', className))
    }
  }, [current, legs])

  return (
    <div className={'map-shell ' + className}>
      <div
        className={'leaflet-host' + (onPin ? ' selectable' : '')}
        ref={node}
        role="region"
        aria-label="Interactive route map"
      />
      <div className="map-actions">
        <button
          type="button"
          className="map-control"
          aria-pressed={streets}
          disabled={!online}
          title={online ? 'Toggle street map' : 'Street detail requires internet'}
          onClick={() => setDetail(!streets)}
        >
          <Layers size={15} />
          {streets ? 'Overview' : 'Streets'}
        </button>
        <button
          type="button"
          className="map-control"
          aria-label="Fit map to route"
          title="Fit route"
          onClick={() => focus.current()}
        >
          <Maximize size={16} />
        </button>
        {current && (
          <button
            type="button"
            className="map-control"
            aria-label="Center on selected position"
            title="Center on position"
            onClick={() => {
              const m = handle.current!
              m.setView(atLon(current, m.getCenter().lng), Math.max(6, m.getZoom()))
            }}
          >
            <Navigation size={16} />
          </button>
        )}
      </div>
      <div className="credits">
        {streets || legs.some((l) => l.source === 'osrm' || l.source === 'railway') ? (
          <>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap contributors
            </a>{' '}
            ·{' '}
            <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">
              Fix the map
            </a>
          </>
        ) : (
          <>
            Natural Earth ·{' '}
            <a href="https://www.geonames.org" target="_blank" rel="noreferrer">
              GeoNames
            </a>
          </>
        )}
      </div>
    </div>
  )
}
