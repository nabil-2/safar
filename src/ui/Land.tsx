import { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  LocateFixed,
  MapPin,
  Plus,
  Route,
  Upload,
  X,
} from 'lucide-react'
import { HOUR, MIN, SECOND } from '../astro/math'
import { asPlace } from '../geo/places'
import { loadTerrain } from '../geo/terrain'
import { duration } from '../geo/time'
import { parseTrack, trackLeg, type RawPoint } from '../travel/import'
import { trackKm, viaLeg } from '../travel/path'
import {
  geometry,
  railLeg,
  railRoute,
  roadChoices,
  roadLeg,
  roadName,
  routeTerrain,
  type Road,
} from '../travel/roads'
import type { Place } from '../travel/types'
import { errorText, km, Notice, Numeric, Switch, Wait, useOnline } from './common'
import { getPosition, PlaceSearch, toShown, units } from './Location'
import { DateTime, realTime, stamp, type Stamp } from './Leg'
import { nextStart, type EntryProps } from './Flight'

interface LandProps extends EntryProps {
  mode: 'road' | 'rail' | 'bus'
}
export function Land({ mode, prefs, previous, onReview, onMap, onPreview, onPins }: LandProps) {
  const rail = mode === 'rail'
  const online = useOnline()
  const [stops, setStops] = useState<(Place | undefined)[]>([previous?.to, undefined])
  const [pin, setPin] = useState(previous ? 1 : 0)
  const [start, setStart] = useState(() =>
    stamp(nextStart(previous), previous?.to.zone ?? prefs.place.zone),
  )
  const [end, setEnd] = useState<Stamp>()
  const [eye, setEye] = useState(mode === 'road' ? 1.3 : 2.4)
  const [network, setNetwork] = useState(online)
  const [detailed, setDetailed] = useState(false)
  const [roads, setRoads] = useState<Road[]>([])
  const [choice, choose] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [custom, setCustom] = useState(mode !== 'road')
  const road = roads[choice]
  const source = network && online
  const from = stops[0],
    to = stops.at(-1),
    set = stops.filter((s): s is Place => !!s)
  const request = useRef<AbortController | null>(null)
  const ready = set.length === stops.length
  const actualStart = () => realTime({ ...start, zone: from?.zone ?? start.zone })
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  useEffect(() => {
    onPins(set)
  }, [stops])
  useEffect(() => {
    onMap((p) => update(pin, asPlace(p)))
    return () => onMap(undefined)
  }, [pin, stops])
  function clear() {
    request.current?.abort()
    setRoads([])
    choose(0)
    setBusy('')
    setError('')
    onPreview(undefined)
  }
  function change(rows: (Place | undefined)[]) {
    clear()
    setStops(rows)
    const blank = rows.findIndex((s) => !s)
    setPin(blank < 0 ? rows.length - 1 : blank)
    setEnd(undefined)
    if (rows[0] && rows[0].zone !== start.zone) setStart(stamp(nextStart(previous), rows[0].zone))
  }
  function update(i: number, item?: Place) {
    change(stops.map((s, k) => (k === i ? item : s)))
  }
  async function gps() {
    setBusy('Reading device location')
    const controller = (request.current = new AbortController())
    try {
      const data = await getPosition()
      if (!controller.signal.aborted)
        update(
          0,
          asPlace({ lat: data.coords.latitude, lon: data.coords.longitude }, 'Device location'),
        )
    } catch (e) {
      if (!controller.signal.aborted) setError(errorText(e))
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }
  function suggestedFinish(r?: Road) {
    if (!to || !ready) return
    try {
      const ms = r
        ? r.duration * SECOND * (mode === 'bus' ? 1.2 : 1)
        : (trackKm(set) / (rail ? 135 : mode === 'bus' ? 55 : 75)) * HOUR
      return stamp(actualStart() + Math.max(5, Math.round(ms / MIN)) * MIN, to.zone)
    } catch {
      return
    }
  }
  const estimate = suggestedFinish(road)
  const finish = end || estimate
  function selectRoad(r: Road, i: number) {
    choose(i)
    const t = actualStart()
    const preview = rail
      ? railLeg(r, set, t, t + r.duration * SECOND, eye, () => 0, 'Preview')
      : roadLeg(r, set, t, null, eye, mode, () => 0, 'Preview')
    onPreview(preview)
  }
  async function calculate() {
    const controller = (request.current = new AbortController())
    setError('')
    try {
      if (!ready || !to) throw new Error('Choose a start, destination and all intermediate stops.')
      const t = actualStart()
      await loadTerrain()
      if (controller.signal.aborted) return
      if (source && !road) {
        setBusy(rail ? 'Finding rail tracks' : 'Finding roads')
        const options = rail
          ? [await railRoute(set, controller.signal)]
          : await roadChoices(set, controller.signal)
        if (controller.signal.aborted) return
        if (!options.length) throw new Error('No route found. Try adjusting your stops.')
        setRoads(options)
        if (!end) setEnd(suggestedFinish(options[0]))
        selectRoad(options[0], 0)
        return
      }
      const when = finish ? realTime(finish) : undefined
      if (when != null && when <= t)
        throw new Error('Arrival must be after departure. Check both local dates.')
      const final = set.map((s, i) =>
        i === 0
          ? { ...s, zone: start.zone }
          : i === set.length - 1 && finish
            ? { ...s, zone: finish.zone }
            : s,
      )
      if (!source) {
        if (!when) throw new Error('Enter a valid departure and arrival time.')
        onReview(viaLeg(final, t, when, eye, mode))
        return
      }
      setBusy('Sampling terrain')
      const terrain = await routeTerrain(geometry(road), detailed, controller.signal)
      if (controller.signal.aborted) return
      if (rail)
        onReview(
          railLeg(
            road,
            final,
            t,
            when ?? t + road.duration * SECOND,
            eye,
            terrain.read,
            terrain.note,
          ),
        )
      else
        onReview(
          roadLeg(
            road,
            final,
            t,
            custom && when ? when : null,
            eye,
            mode,
            terrain.read,
            terrain.note,
          ),
        )
    } catch (e) {
      if (!controller.signal.aborted) setError(errorText(e))
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }
  return (
    <div className="form-stack">
      <div className="split">
        <strong>Stops</strong>
        <button className="text-btn" onClick={() => void gps()} disabled={!!busy}>
          <LocateFixed size={15} />
          Use my location
        </button>
      </div>
      <div className="endpoints">
        {stops.map((p, i) => {
          const title = i === 0 ? 'From' : i === stops.length - 1 ? 'To' : 'Via ' + i
          return (
            <div className="stop" key={i}>
              <div className="pin-select">
                <button
                  type="button"
                  onClick={() => setPin(i)}
                  aria-label={'Set ' + title + ' on map'}
                  title={'Set ' + title + ' on map'}
                  aria-pressed={i === pin}
                >
                  {i < 26 ? String.fromCharCode(i + 65) : i + 1}
                </button>
                {i > 0 && i !== stops.length - 1 && (
                  <button
                    className="tiny"
                    title={'Remove ' + title}
                    aria-label={'Remove ' + title}
                    onClick={() => change(stops.filter((_, k) => i !== k))}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <PlaceSearch
                label={title}
                selected={p}
                placeholder={rail ? 'Station, city or coordinates' : 'City, address or coordinates'}
                onSelect={(v) => update(i, v)}
                clear={() => update(i)}
              />
            </div>
          )
        })}
        <button
          className="swap"
          title="Reverse stops"
          aria-label="Reverse stops"
          onClick={() => change([...stops].reverse())}
        >
          <ArrowUpDown size={16} />
        </button>
      </div>
      <div className="split">
        <button className="text-btn" onClick={() => change([...stops.slice(0, -1), undefined, to])}>
          <Plus size={16} />
          Add stop
        </button>
        <small>
          <MapPin size={14} /> Map sets{' '}
          {pin === 0 ? 'start' : pin === stops.length - 1 ? 'destination' : 'stop ' + pin}
        </small>
      </div>
      <DateTime
        title="Departure"
        value={start}
        onChange={(s) => {
          setStart(s)
          if (from && s.zone !== from.zone) setStops([{ ...from, zone: s.zone }, ...stops.slice(1)])
          setEnd(undefined)
        }}
      />
      {online ? (
        <Switch
          title={rail ? 'Follow mapped railways' : 'Follow roads'}
          checked={network}
          onChange={(v) => {
            setNetwork(v)
            clear()
            setEnd(undefined)
          }}
          hint={
            network
              ? rail
                ? 'Find a likely path between stations using BRouter. Confirm it against your train.'
                : 'Get road geometry and directions from OSRM.'
              : 'Connect your stops with straight segments offline.'
          }
        />
      ) : (
        <Notice>Offline · Using straight segments. Import a track for more detail.</Notice>
      )}
      {source && road && (
        <div className="stack-sm">
          {roads.map((r, i) => (
            <button
              key={i}
              className="result"
              aria-pressed={choice === i}
              onClick={() => {
                try {
                  selectRoad(r, i)
                  setEnd(suggestedFinish(r))
                } catch (e) {
                  setError(errorText(e))
                }
              }}
            >
              <span>
                <strong>{rail ? 'Railway estimate' : roadName(r)}</strong>
                <small>
                  {km(r.distance / 1000)} · {duration(r.duration * SECOND)}{' '}
                  {rail ? 'at 135 km/h' : 'driving'}
                </small>
              </span>
              {i === choice && <Check size={18} />}
            </button>
          ))}
          <Switch
            title="Detailed terrain"
            checked={detailed}
            onChange={setDetailed}
            hint="Request finer elevation tiles from Mapzen on AWS. Gaps use the global grid."
          />
        </div>
      )}
      {source && road && mode === 'road' && (
        <Switch
          title="Set my arrival time"
          checked={custom}
          onChange={setCustom}
          hint="Allow for different speeds, traffic or your own schedule."
        />
      )}
      {(!source || custom) && finish && (
        <DateTime title="Arrival" value={finish} onChange={setEnd} />
      )}
      {rail && finish && (
        <p className="hint">
          Enter your scheduled arrival. Use separate legs for long stops or connections.
        </p>
      )}
      <details className="settings-group">
        <summary>
          Height above ground · {toShown(eye, prefs.feet)} {prefs.feet ? 'ft' : 'm'}
          <ChevronDown className="arrow" size={16} />
        </summary>
        <Numeric
          label="Observer height"
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          value={toShown(eye, prefs.feet)}
          onChange={(v) => setEye(v * units(prefs.feet))}
          unit={prefs.feet ? 'ft' : 'm'}
        />
      </details>
      {error && <Notice kind="bad">{error}</Notice>}
      {busy ? (
        <button className="secondary" onClick={() => clear()}>
          <Wait>{busy}</Wait> · Cancel
        </button>
      ) : (
        <button className="primary" onClick={() => void calculate()}>
          {!source || road ? (
            <>
              Review route <ArrowRight size={17} />
            </>
          ) : (
            <>
              <Route size={17} />
              Find {rail ? 'rail' : 'road'} route
            </>
          )}
        </button>
      )}
      {source && (
        <small>
          Selected stops go to{' '}
          {rail ? (
            <a target="_blank" rel="noreferrer" href="https://brouter.de/">
              BRouter
            </a>
          ) : (
            <a href="https://routing.openstreetmap.de/" target="_blank" rel="noreferrer">
              OSRM by FOSSGIS
            </a>
          )}
          . Map data ©{' '}
          <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
            OpenStreetMap contributors
          </a>
          . {mode === 'bus' ? 'The bus estimate uses roads and your travel time.' : ''}
        </small>
      )}
    </div>
  )
}

export function ImportTrack({ prefs, previous, onReview, onPins }: EntryProps) {
  const [data, setData] = useState<RawPoint[]>()
  const [name, setName] = useState('')
  const [start, setStart] = useState<Stamp>()
  const [end, setEnd] = useState<Stamp>()
  const [height, setHeight] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function parse(f: File) {
    setError('')
    setData(undefined)
    setLoading(true)
    onPins([])
    try {
      const [text] = await Promise.all([f.text(), loadTerrain()])
      const rows = parseTrack(text)
      const a = rows[0],
        b = rows.at(-1)!
      const from = asPlace(a, 'Track start'),
        to = asPlace(b, 'Track end')
      const first = a.t ?? nextStart(previous)
      const last = b.t ?? first + Math.max(5 * MIN, Math.round((trackKm(rows) / 80) * 60) * MIN)
      setStart(stamp(first, from.zone))
      setEnd(stamp(last, to.zone))
      setData(rows)
      setName(f.name)
      onPins([from, to])
      setHeight(rows.some((r) => r.altitude != null) ? 0 : 1.7)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }
  function proceed() {
    if (!data || !start || !end) return
    try {
      const a = realTime(start),
        b = realTime(end)
      const prev = data[0].t,
        last = data.at(-1)!.t
      const leg = trackLeg(
        data,
        name,
        prev != null && Math.floor(prev / MIN) === a / MIN ? prev : a,
        last != null && Math.floor(last / MIN) === b / MIN ? last : b,
        height,
      )
      leg.from.zone = start.zone
      leg.to.zone = end.zone
      onReview(leg)
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <div className="form-stack">
      <input
        type="file"
        ref={file}
        hidden
        accept=".gpx,.kml,.csv,.geojson,.json,.xml,.tsv"
        aria-label="Import track"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void parse(f)
          e.target.value = ''
        }}
      />
      <button
        className="drop-area"
        disabled={loading}
        onClick={() => file.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const f = e.dataTransfer.files[0]
          if (f) void parse(f)
        }}
      >
        {loading ? (
          <Wait>Reading track</Wait>
        ) : (
          <>
            <Upload size={23} />
            <b>{data ? name : 'Choose a track file'}</b>
            <small>
              {data
                ? data.length.toLocaleString() + ' positions · ' + km(trackKm(data))
                : 'GPX, KML, GeoJSON or CSV'}
            </small>
          </>
        )}
      </button>
      <p className="hint">
        Import a flight, rail line, ferry or any other route. The file stays on this device.
      </p>
      {data && start && end && (
        <>
          <DateTime title="Departure" value={start} onChange={setStart} />
          <DateTime title="Arrival" value={end} onChange={setEnd} />
          <Numeric
            label="Height to add"
            min={0}
            max={Number.MAX_SAFE_INTEGER}
            value={toShown(height, prefs.feet)}
            onChange={(v) => setHeight(v * units(prefs.feet))}
            unit={prefs.feet ? 'ft' : 'm'}
            help="Added to recorded altitude, or to the ground if the track has no altitude."
          />
          <button className="primary" onClick={proceed}>
            Review track <ArrowRight size={17} />
          </button>
        </>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
      <details className="settings-group">
        <summary>
          Track formats
          <ChevronDown className="arrow" size={16} />
        </summary>
        <div className="prose">
          <p>
            Use a GPX track or route, KML LineString or gx:Track, GeoJSON LineString, or CSV with
            lat and lon in decimal degrees.
          </p>
          <p>
            Optional CSV columns include time_utc, altitude_m or altitude_ft, ground_m and
            horizon_m. Heights are relative to sea level. Use increasing ISO timestamps with a zone,
            such as 2026-03-20T08:30:00Z.
          </p>
          <p>
            Missing times use distances between points. Missing heights use adjacent heights or the
            offline terrain grid.
          </p>
        </div>
      </details>
    </div>
  )
}
