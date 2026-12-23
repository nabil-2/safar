import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react'
import { Check, Crosshair, LocateFixed, MapPin, Mountain, Plane, Search, X } from 'lucide-react'
import type { Coordinate } from '../astro/math'
import { horizonDips } from '../astro/optics'
import { installed } from '../mobile/platform'
import { coordinateText } from '../geo/geometry'
import {
  asPlace,
  country,
  getDirectory,
  parseCoordinates,
  searchStreet,
  type Directory,
} from '../geo/places'
import { detailedTerrain, elevation, horizon, loadTerrain, terrainReady } from '../geo/terrain'
import { zoneAt, zoneLabel, validZone } from '../geo/time'
import type { Place, Location } from '../travel/types'
import {
  Modal,
  Numeric,
  Select,
  Tabs,
  Wait,
  Notice,
  errorText,
  markHeight,
  useOnline,
} from './common'

const RouteMap = lazy(() => import('./Map'))
export function useDirectory() {
  const [dir, setDir] = useState<Directory>()
  useEffect(() => {
    let live = true
    getDirectory()
      .then((d) => {
        if (live) setDir(d)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return dir
}
export const placeName = (place: Place, region = false) =>
  [place.code, place.name, region ? country(place.region) : '']
    .filter(Boolean)
    .join(region ? ', ' : ' · ')

export function PlaceSearch({
  label,
  selected,
  air = false,
  onSelect,
  placeholder,
  clear,
  pinned = false,
}: {
  label: string
  selected?: Place | null
  air?: boolean
  onSelect: (p: Place) => void
  placeholder?: string
  clear?: () => void
  pinned?: boolean
}) {
  const dir = useDirectory()
  const ref = useRef<HTMLInputElement>(null)
  const [term, set] = useState('')
  const [focus, setFocus] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [extra, setExtra] = useState<Place[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const online = useOnline()
  const request = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  const normalized = term.trim()
  const options = useMemo(() => {
    if (!normalized) return []
    const coordinates = parseCoordinates(normalized)
    return coordinates ? [coordinates] : [...extra, ...(dir?.search(normalized, air) ?? [])]
  }, [normalized, dir, extra, air])
  const show = !!normalized && (pinned || focus)
  const change = (v: string) => {
    request.current?.abort()
    set(v)
    setExtra([])
    setMessage('')
    setBusy(false)
    setHighlight(0)
  }
  const choose = (p: Place) => {
    onSelect(p)
    change('')
    setFocus(false)
    ref.current?.blur()
  }
  const street = async () => {
    setBusy(true)
    setMessage('')
    const controller = (request.current = new AbortController())
    try {
      const result = await searchStreet(term, controller.signal)
      if (!controller.signal.aborted) {
        setExtra(result)
        if (!result.length) setMessage('No street address found.')
      }
    } catch (e) {
      if (!controller.signal.aborted) setMessage(errorText(e))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <div
      className={'place-search' + (pinned ? ' pinned' : '')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false)
      }}
    >
      <label className="form-field">
        <span>{label}</span>
        <div className="search-field">
          {air ? <Plane size={17} /> : <Search size={17} />}
          <input
            ref={ref}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            aria-label={label}
            type="text"
            placeholder={
              focus || !selected
                ? (placeholder ?? (air ? 'Airport or code' : 'City or latitude, longitude'))
                : ''
            }
            value={focus || !selected || pinned ? term : placeName(selected)}
            onFocus={() => setFocus(true)}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && show) {
                e.preventDefault()
                e.stopPropagation()
                change('')
              }
              if (e.key === 'ArrowDown' && options.length) {
                e.preventDefault()
                setHighlight((highlight + 1) % options.length)
              }
              if (e.key === 'ArrowUp' && options.length) {
                e.preventDefault()
                setHighlight((highlight - 1 + options.length) % options.length)
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                if (options[highlight]) choose(options[highlight])
                else if (!air && online) void street()
              }
            }}
          />
          {(term || (selected && clear)) && (
            <button
              type="button"
              className="tiny"
              aria-label={'Clear ' + label}
              onClick={(e) => {
                e.preventDefault()
                if (!term) clear?.()
                change('')
                ref.current?.focus()
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </label>
      {show && (
        <div className="suggestions" onMouseDown={(e) => e.preventDefault()}>
          {!air &&
            online &&
            normalized.length >= 3 &&
            !parseCoordinates(normalized) &&
            !extra.length && (
              <button
                type="button"
                disabled={busy}
                className="remote-search"
                onClick={() => void street()}
              >
                {busy ? <Wait /> : <Search size={15} />}Search street addresses online
              </button>
            )}
          {message && <small>{message}</small>}
          {options.map((p, i) => (
            <button
              type="button"
              key={p.lat + '-' + p.lon + '-' + i}
              className={highlight === i ? 'focus' : ''}
              onClick={() => choose(p)}
            >
              {p.code ? <b className="airport-code">{p.code}</b> : <MapPin size={16} />}
              <span>
                {p.name}
                <small>
                  {[country(p.region), p.icao, coordinateText(p, 2)].filter(Boolean).join(' · ')}
                </small>
              </span>
            </button>
          ))}
          {!options.length && !busy && (
            <small>
              {dir
                ? 'No local match. Try a map pin or decimal coordinates.'
                : 'Loading the place index…'}
            </small>
          )}
        </div>
      )}
    </div>
  )
}

export function getPosition() {
  if (installed) return import('../mobile/device').then((m) => m.position())
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Device location is unavailable. Enter coordinates or choose a place.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      () =>
        reject(
          new Error('Could not access location. Check your device permission or enter a place.'),
        ),
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 14000 },
    )
  })
}

const choices = {
  ground: 'Local ground',
  terrain: 'Estimate from nearby terrain',
  sea: 'Sea level',
  manual: 'Enter horizon elevation',
}
export const units = (feet: boolean) => (feet ? 0.3048 : 1)
export const toShown = (n: number, feet: boolean) => Math.round((n / units(feet)) * 10) / 10
export const terrestrial = (p: Place, eye = 1.7): Location => ({
  ...p,
  altitude: p.ground + eye,
  horizon: p.ground,
  horizonSource: 'ground',
})
const zones = Array.from(
  new Set([
    'UTC',
    ...Intl.supportedValuesOf('timeZone'),
    ...Array.from({ length: 27 }, (_, i) => 'Etc/GMT' + (i - 14 > 0 ? '+' : '') + (i - 14)).filter(
      validZone,
    ),
  ]),
)
export function TimeZoneSelect({
  value,
  onChange,
  label = 'Time zone',
}: {
  value: string
  onChange: (v: string) => void
  label?: string
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {[...new Set([value, ...zones])].map((z) => (
          <option key={z} value={z}>
            {z.replace(/_/g, ' ')}
            {z === value || z.startsWith('Etc/') ? ' · ' + zoneLabel(Date.now(), z) : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

export function LocationDialog({
  current,
  feet,
  onClose,
  onSelect,
}: {
  current: Location
  feet: boolean
  onClose: () => void
  onSelect: (p: Location) => void
}) {
  const [site, setSite] = useState(current)
  const [tab, setTab] = useState<'search' | 'map' | 'manual'>('search')
  const [measure, setMeasure] = useState<'agl' | 'msl'>('agl')
  const [busy, setBusy] = useState('')
  const [hint, setHint] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(terrainReady())
  const online = useOnline()
  const agl = site.altitude - site.ground
  const factor = units(feet),
    unit = feet ? 'ft' : 'm'
  const pins = useMemo(() => [site], [site])
  const display = (v: number) => toShown(v, feet)
  const ticket = useRef(0)
  useEffect(() => {
    loadTerrain()
      .then(() => setReady(true))
      .catch(() => {})
  }, [])
  function edit(p: Location) {
    setSite({
      ...p,
      horizon:
        p.horizonSource === 'ground'
          ? p.ground
          : p.horizonSource === 'terrain'
            ? horizon(p, p.altitude, p.ground)
            : p.horizonSource === 'sea'
              ? Math.min(p.altitude, 0)
              : p.horizon,
    })
    setError('')
    setHint('')
  }
  function select(p: Place) {
    ticket.current++
    setBusy('')
    const next = terrestrial(p)
    edit({ ...next, horizonSource: ready ? 'terrain' : 'ground' })
    setMeasure('agl')
  }
  function coordinate(p: Coordinate) {
    select(asPlace({ lat: p.lat, lon: p.lon }))
  }
  function groundChange(ground: number) {
    edit({
      ...site,
      ground,
      altitude: measure === 'agl' ? ground + agl : Math.max(ground, site.altitude),
      elevationSource: 'manual',
    })
  }
  async function gps() {
    const n = ++ticket.current
    setBusy('gps')
    setError('')
    try {
      const { coords: c } = await getPosition()
      if (n !== ticket.current) return
      const p = asPlace({ lat: c.latitude, lon: c.longitude }, 'Device location')
      const next = terrestrial(p)
      if (c.altitude != null) {
        next.altitude = c.altitude
        next.ground = Math.min(next.altitude, p.ground)
        next.horizon = horizon(p, next.altitude, next.ground)
        next.horizonSource = 'terrain'
        next.elevationSource = 'device'
        setMeasure('msl')
      }
      setSite(next)
      setHint(
        'Position accuracy about ' +
          markHeight(c.accuracy, feet) +
          '. ' +
          (c.altitude != null
            ? 'Device altitude may use the GPS ellipsoid. Check it against local elevation.'
            : 'No device altitude. Check the estimated ground height.'),
      )
    } catch (e) {
      if (n === ticket.current) setError(errorText(e))
    } finally {
      if (n === ticket.current) setBusy('')
    }
  }
  async function terrain() {
    const n = ++ticket.current
    setError('')
    setBusy('dem')
    try {
      const result = await detailedTerrain([site])
      if (n !== ticket.current) return
      if (!result.count)
        throw new Error('Detailed terrain unavailable here. Adjust the height manually.')
      const ground = result.read(site)
      const altitude = measure === 'agl' ? ground + agl : Math.max(ground, site.altitude)
      setSite({
        ...site,
        ground,
        altitude,
        elevationSource: 'detailed',
        horizon: horizon(site, altitude, ground, result.read),
        horizonSource: 'terrain',
      })
      setHint('Ground sampled from terrain. Nearby relief is approximate.')
    } catch (e) {
      if (n === ticket.current) setError(errorText(e))
    } finally {
      if (n === ticket.current) setBusy('')
    }
  }
  return (
    <Modal
      title="Location & height"
      onClose={onClose}
      footer={
        <>
          <button className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={!!busy || site.horizon > site.altitude}
            onClick={() => {
              onSelect(site)
              onClose()
            }}
          >
            <Check size={17} />
            Use location
          </button>
        </>
      }
    >
      <Tabs
        active={tab}
        onChange={setTab}
        aria="Location input"
        items={{ search: 'Search', map: 'Map pin', manual: 'Coordinates' }}
      />
      {tab === 'search' ? (
        <div className="form-stack">
          <PlaceSearch
            pinned
            label="Find a place"
            placeholder="City, airport or coordinates"
            onSelect={select}
          />
          <button className="text-btn" disabled={!!busy} onClick={() => void gps()}>
            {busy === 'gps' ? <Wait /> : <LocateFixed size={17} />}Use my location
          </button>
        </div>
      ) : tab === 'map' ? (
        <div className="stack-sm">
          <Suspense fallback={<Wait>Opening map</Wait>}>
            <RouteMap pins={pins} initialZoom={5} onPin={coordinate} className="small-map" />
          </Suspense>
          <p className="hint">
            <Crosshair size={14} /> Tap the map to move the pin. The time zone is estimated.
          </p>
        </div>
      ) : (
        <div className="field-pair">
          <Numeric
            label="Latitude"
            value={site.lat}
            min={-90}
            max={90}
            step={0.00001}
            onChange={(lat) => coordinate({ lat, lon: site.lon })}
            help="South is negative."
          />
          <Numeric
            label="Longitude"
            value={site.lon}
            min={-180}
            max={180}
            step={0.00001}
            onChange={(lon) => coordinate({ lon, lat: site.lat })}
            help="West is negative."
          />
        </div>
      )}
      <div className="site-readout">
        <MapPin size={18} />
        <div>
          <strong>{placeName(site, true)}</strong>
          <small>
            {coordinateText(site, 5)} · {zoneLabel(Date.now(), site.zone)}
          </small>
        </div>
      </div>
      <div className="form-stack">
        <TimeZoneSelect value={site.zone} onChange={(zone) => edit({ ...site, zone })} />
        {site.zone !== zoneAt(site) && (
          <button className="text-btn" onClick={() => edit({ ...site, zone: zoneAt(site) })}>
            Use estimated zone
          </button>
        )}
        <div className="split">
          <h3>Observer height</h3>
          {online && (
            <button className="text-btn" disabled={!!busy} onClick={() => void terrain()}>
              {busy === 'dem' ? <Wait /> : <Mountain size={16} />}Look up terrain
            </button>
          )}
        </div>
        <Tabs
          active={measure}
          onChange={setMeasure}
          aria="Height measurement"
          items={{ agl: 'Above ground', msl: 'Above sea level' }}
        />
        <div className="field-pair">
          <Numeric
            label="Ground elevation"
            value={display(site.ground)}
            min={display(-500)}
            max={display(9000)}
            unit={unit}
            onChange={(v) => groundChange(v * factor)}
          />
          <Numeric
            label={measure === 'agl' ? 'Height above ground' : 'Observer altitude'}
            value={display(measure === 'agl' ? agl : site.altitude)}
            min={measure === 'agl' ? 0 : display(site.ground)}
            max={Number.MAX_SAFE_INTEGER}
            unit={unit}
            onChange={(v) =>
              edit({
                ...site,
                altitude: Math.max(site.ground, (measure === 'agl' ? site.ground : 0) + v * factor),
              })
            }
          />
        </div>
        <p className="hint">
          Ground source · {site.elevationSource ?? 'manual'}. Observer at{' '}
          {markHeight(site.altitude, feet)} above sea level.
        </p>
        <Select
          label="Reference horizon"
          choices={choices}
          value={site.horizonSource}
          onChange={(horizonSource) => edit({ ...site, horizonSource })}
          help="On a plateau, use its surrounding elevation. Over open water, use sea level."
        />
        {site.horizonSource === 'manual' && (
          <Numeric
            label="Horizon above sea level"
            value={display(site.horizon)}
            unit={unit}
            min={display(-500)}
            max={display(site.altitude)}
            onChange={(v) => edit({ ...site, horizon: v * factor })}
          />
        )}
        {site.horizon > site.altitude ? (
          <Notice kind="bad">The reference horizon must be at or below your altitude.</Notice>
        ) : (
          <p className="hint">
            Horizon at {markHeight(site.horizon, feet)} · effective dip{' '}
            {horizonDips(site).effective.toFixed(2)}°
          </p>
        )}
        {hint && <Notice>{hint}</Notice>}
        {error && <Notice kind="bad">{error}</Notice>}
        {!ready && (
          <button
            className="text-btn"
            onClick={() => {
              const ground = elevation(site)
              if (terrainReady()) groundChange(ground)
            }}
            disabled={!terrainReady()}
          >
            Global terrain is loading
          </button>
        )}
      </div>
    </Modal>
  )
}
