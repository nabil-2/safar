import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import { Layers, Maximize, Navigation, X } from 'lucide-react'
import { clamp, wrap, type Coordinate } from '../astro/math'
import { names } from '../astro/rules'
import { clock, dateLabel } from '../geo/time'
import { geographic, mapSheet, projectPolar, type Sheet } from '../geo/projection'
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

interface MapStop {
  pt: L.LatLng
  name: string
  code?: string
  air?: boolean
  /** Position on the physical track, before timetable rounding. */
  t?: number
  /** Calendar minute for a prayer, using the journey's rules. */
  display?: number
}
interface StopList {
  items: MapStop[]
  target?: HTMLElement
  right: boolean
}

/** Repeated crossings, connections and stops can lie a few pixels apart
 * on a world map. Give them one usable target and a chronological menu. */
function renderStops(
  map: L.Map,
  layer: L.LayerGroup,
  stops: MapStop[],
  show: (list: StopList | undefined) => void,
  seek?: (t: number) => void,
) {
  layer.clearLayers()
  const groups: { center: L.Point; stops: MapStop[] }[] = []
  for (const item of stops) {
    const center = map.latLngToLayerPoint(item.pt)
    const near = groups.find(
      (g) =>
        Math.abs(center.x - g.center.x) < (item.air || g.stops[0].air ? 38 : 27) &&
        Math.abs(center.y - g.center.y) < 27,
    )
    if (near) near.stops.push(item)
    else groups.push({ center, stops: [item] })
  }
  for (const group of groups) {
    const first = group.stops[0]
    const many = group.stops.length > 1
    const caption = many ? first.name + ' and ' + (group.stops.length - 1) + ' more' : first.name
    const className = first.code ? 'route-pin' + (first.air ? ' air' : '') : 'event-pin'
    const count = many ? String(group.stops.length) : ''
    const target = L.marker(first.pt, {
      icon: icon(first.code || count, className + (many ? ' grouped' : '')),
      title: caption,
      keyboard: !!seek || many,
      zIndexOffset: first.code ? 300 : 0,
    })
      .bindTooltip(label(caption), { direction: 'top', offset: [0, -12] })
      .addTo(layer)
    if (!many) {
      if (seek && first.t != null)
        target.on('click', () => {
          show(undefined)
          seek(first.t!)
        })
      continue
    }
    target.on('click', () => {
      target.closeTooltip()
      show({
        items: [...group.stops].sort((a, b) => (a.t ?? 0) - (b.t ?? 0)),
        target: target.getElement(),
        right: map.latLngToContainerPoint(first.pt).x < map.getSize().x / 2,
      })
    })
  }
}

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
  twelve?: boolean
  alternatives?: TrackPoint[][]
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
  emptyAlternatives: TrackPoint[][] = [],
  emptyEvents: Crossing[] = [],
  emptyPins: Place[] = []
export default function RouteMap(props: MapProps) {
  const { legs, pins, center, alternatives } = props
  const sheet = useMemo(
    () =>
      mapSheet([
        ...(legs ?? []).map((l) => l.points),
        ...(alternatives ?? []),
        pins ?? [],
        center ? [center] : [],
      ]),
    [legs, pins, center, alternatives],
  )
  return <MapSheet key={sheet} {...props} sheet={sheet} />
}
function MapSheet({
  sheet,
  legs = emptyLegs,
  twelve = false,
  alternatives = emptyAlternatives,
  pins = emptyPins,
  events = emptyEvents,
  current,
  onSeek,
  onPin,
  center,
  initialZoom,
  className = '',
  streetDefault = false,
}: MapProps & { sheet: Sheet }) {
  const atLon = (p: Coordinate, lon: number) => {
    if (sheet) {
      const pt = projectPolar(sheet, p.lat, p.lon)
      return L.latLng(pt.lat, pt.lon)
    }
    return L.latLng(clamp(p.lat, -85.05, 85.05), lon + wrap(p.lon - lon))
  }
  const node = useRef<HTMLDivElement>(null)
  const handle = useRef<L.Map | null>(null)
  const cursor = useRef<L.Marker | null>(null)
  const focus = useRef(() => {})
  const callbacks = useRef({ onSeek, onPin })
  callbacks.current = { onSeek, onPin }
  const [detail, setDetail] = useState(streetDefault)
  const [list, setList] = useState<StopList>()
  const panel = useRef<HTMLDivElement>(null)
  function closeList() {
    setList(undefined)
    list?.target?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (list) panel.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [list])
  const online = useOnline()
  const streets = !sheet && detail && online
  const lines = useRef<{ leg: Leg; pts: L.LatLng[] }[]>([])
  useEffect(() => {
    const map = L.map(node.current!, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      worldCopyJump: false,
      // Use Leaflet's SVG paths. A queued canvas redraw can run after a
      // comparison map has closed and its canvas context has been released.
      // The offline terrain tiles have their own canvas lifecycle.
      preferCanvas: false,
      zoomSnap: 0.25,
      minZoom: 0,
      maxZoom: 18,
      ...(sheet
        ? {
            maxBounds: L.latLngBounds([
              [-85.06, -180],
              [85.06, 180],
            ]),
            maxBoundsViscosity: 1,
          }
        : {}),
    }).setView([35, 18], 2)
    handle.current = map
    const land = new OfflineMap(
      { maxNativeZoom: 10, maxZoom: 18, keepBuffer: 1, noWrap: !!sheet },
      sheet,
    ).addTo(map)
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    map.on('click movestart', () => setList(undefined))
    map.on('click', (e) => {
      const p = geographic(sheet, e.latlng.lat, e.latlng.lng)
      if (p && Math.abs(p.lat) <= 90) callbacks.current.onPin?.(p)
    })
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
    if (!streets) return cityLabels(map, sheet)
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
    setList(undefined)
    const bounds = L.latLngBounds([])
    let lon = legs[0]?.from.lon ?? pins[0]?.lon ?? center?.lon ?? 0
    lines.current = []
    const stopLayer = L.layerGroup().addTo(overlay)
    const stops: MapStop[] = []
    const marker = (p: Place, v: L.LatLng, i: number, t?: number) => {
      const name = p.code || (i < 26 ? String.fromCharCode(i + 65) : String(i + 1))
      stops.push({ pt: v, name: shortName(p), code: name, air: !!p.code, t })
      bounds.extend(v)
    }
    let legNo = 0
    const paintPath = (path: TrackPoint[], pts: L.LatLng[], secondary = false) => {
      const style = {
        interactive: false,
        color: secondary ? '#6b5b9e' : '#066b61',
        weight: secondary ? 2 : 4,
        opacity: secondary ? 0.73 : 1,
      }
      if (path.some((p) => p.gap)) L.polyline(pts, { ...style, opacity: 0.14 }).addTo(overlay)
      let start = 0
      for (let i = 2; i <= pts.length; i++) {
        if (i === pts.length || path[i].gap !== path[i - 1].gap) {
          L.polyline(pts.slice(start, i), {
            ...style,
            dashArray: path[i - 1].gap ? (secondary ? '3 6' : '4 8') : undefined,
          }).addTo(overlay)
          start = i - 1
        }
      }
    }
    for (const path of alternatives) {
      let pivot = lon
      const points = path.map((p) => {
        const v = atLon(p, pivot)
        pivot = v.lng
        bounds.extend(v)
        return v
      })
      paintPath(path, points, true)
    }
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
      paintPath(leg.points, pts)
      if (callbacks.current.onSeek) {
        L.polyline(pts, { weight: 24, opacity: 0.001, bubblingMouseEvents: false })
          .on('click', (e) => {
            setList(undefined)
            callbacks.current.onSeek?.(seek(map, pts, leg.points, e.latlng))
          })
          .addTo(overlay)
      }
      if (!legNo) marker(leg.from, pts[0], legNo, leg.points[0].t)
      marker(leg.to, pts.at(-1)!, ++legNo, leg.points.at(-1)!.t)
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
      stops.push({ pt, name: names[e.key], t: e.t, display: e.display })
    }
    focus.current = () => {
      if (
        bounds.isValid() &&
        (bounds.getNorth() !== bounds.getSouth() || bounds.getEast() !== bounds.getWest())
      )
        map.fitBounds(bounds, {
          paddingTopLeft: [38, map.getSize().x < 440 ? 67 : 53],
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
    const draw = () =>
      renderStops(
        map,
        stopLayer,
        stops,
        setList,
        callbacks.current.onSeek ? (t) => callbacks.current.onSeek?.(t) : undefined,
      )
    draw()
    map.on('zoomend', draw)
    return () => {
      map.off('zoomend', draw)
      overlay.remove()
    }
  }, [legs, alternatives, pins, initialZoom, events, center])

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
    if (!map.getBounds().contains(ll) && map.getSize().x > 0) {
      map.panInside(ll, { padding: L.point(46, 45), animate: false })
    }
    if (!cursor.current)
      cursor.current = L.marker(ll, {
        icon: icon('', className),
        interactive: false,
        keyboard: false,
        zIndexOffset: 1000,
      }).addTo(map)
    else {
      cursor.current.setLatLng(ll)
      if (cursor.current.options.icon?.options.className !== className)
        cursor.current.setIcon(icon('', className))
    }
  }, [current, legs])

  return (
    <div className={'map-shell ' + className + (list ? ' listing' : '')}>
      <div
        className={'leaflet-host' + (onPin ? ' selectable' : '')}
        ref={node}
        role="region"
        aria-label="Interactive route map"
      />
      {list && (
        <div
          ref={panel}
          className={'map-stops' + (list.right ? ' right' : '')}
          role="group"
          aria-label="Points on the route"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              closeList()
            }
          }}
        >
          <div className="map-stop-list">
            {list.items.map((stop, i) => {
              const t = stop.t
              const time = stop.display ?? t
              const info = (
                <>
                  <span>{stop.name}</span>
                  {time != null && (
                    <small>
                      {dateLabel(time, 'UTC')} · {clock(time, 'UTC', twelve)} UTC
                    </small>
                  )}
                </>
              )
              return onSeek && t != null ? (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    closeList()
                    onSeek(t)
                  }}
                >
                  {info}
                </button>
              ) : (
                <div key={i}>{info}</div>
              )
            })}
          </div>
          <button
            type="button"
            className="tiny"
            aria-label="Close route points"
            onClick={closeList}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <div className="map-actions">
        {sheet ? (
          <span className="map-control polar-label">
            {sheet === 1 ? 'North' : 'South'} polar view
          </span>
        ) : (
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
        )}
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
