import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Cloud,
  Plane,
  Search,
} from 'lucide-react'
import { HOUR, MIN, type Coordinate } from '../astro/math'
import { asPlace } from '../geo/places'
import { clock, dateLabel, duration, localDate, dayDifference } from '../geo/time'
import { lookupService, serviceCatalogue, type Service } from '../travel/services'
import { airlineName, asCallsign, asTicket, getArchive, type Archive } from '../travel/archive'
import { endOf, estimateAirDuration, greatCircleFlight, startOf } from '../travel/path'
import { findFlights } from '../travel/findFlights'
import { FlightSequence } from './FlightSequence'
import { CompareFlights } from './FlightDetails'
import type { Leg, Place } from '../travel/types'
import type { Prefs } from '../storage/local'
import { errorText, Numeric, Notice, Tabs, Wait, useOnline } from './common'
import { PlaceSearch, toShown, units, useDirectory } from './Location'
import { DateTime, realTime, routeTitle, stamp, type Stamp } from './Leg'

export type EntryMode = Exclude<Leg['mode'], 'layover'>
export interface EntryProps {
  prefs: Prefs
  previous?: Leg
  onReview: (leg: Leg) => void
  onPins: (p: Place[]) => void
  onPreview: (leg: Leg | undefined) => void
  onMap: (fn: ((p: Coordinate) => void) | undefined) => void
}
export const nextStart = (leg?: Leg) =>
  leg
    ? Math.ceil((endOf(leg) + 90 * MIN) / MIN) * MIN
    : Math.ceil((Date.now() + HOUR) / HOUR) * HOUR

function AutoComplete({
  value,
  set,
  search,
}: {
  value: string
  set: (v: string) => void
  search: (v: string) => void
}) {
  const [book, setBook] = useState<Archive>()
  const [services, setServices] = useState<Uint8Array>(new Uint8Array())
  const [show, setShow] = useState(false)
  const [index, focus] = useState(-1)
  useEffect(() => {
    getArchive()
      .then(setBook)
      .catch(() => {})
    serviceCatalogue()
      .then(setServices)
      .catch(() => {})
  }, [])
  const options = useMemo(() => {
    const list: [string, string, string][] = (book?.suggestions(value) ?? []).map(([v, a, b]) => [
      v,
      a,
      b,
    ])
    for (const [v, a, b] of lookupService(services, value, true)) {
      if (list.length === 6) break
      if (!list.some(([s, f, t]) => s === v && a === f && b === t)) list.push([v, a, b])
    }
    return list.some(([call]) => asCallsign(call) === asCallsign(value)) ? [] : list
  }, [book, services, value])
  const pick = (call: string) => {
    const ticket = asTicket(call)
    set(ticket)
    setShow(false)
    search(ticket)
  }
  return (
    <div
      className="place-search pinned"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setShow(false)
      }}
    >
      <label className="form-field">
        <span>Flight number</span>
        <div className="search-field">
          <Plane size={17} />
          <input
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-label="Flight number"
            value={value}
            maxLength={14}
            placeholder="e.g. LH400"
            onChange={(e) => {
              set(e.target.value.toUpperCase())
              setShow(true)
              focus(-1)
            }}
            onFocus={() => setShow(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShow(false)
              if (e.key === 'ArrowDown' && options.length) {
                e.preventDefault()
                setShow(true)
                focus((index + 1) % options.length)
              }
              if (e.key === 'ArrowUp' && options.length) {
                e.preventDefault()
                focus((index - 1 + options.length) % options.length)
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                setShow(false)
                if (show && options[index]) pick(options[index][0])
                else search(value)
              }
            }}
          />
        </div>
      </label>
      {show && options.length > 0 && (
        <div className="suggestions" onMouseDown={(e) => e.preventDefault()}>
          {options.map(([call, a, b], i) => (
            <button
              type="button"
              className={index === i ? 'focus' : ''}
              key={i}
              onClick={() => pick(call)}
            >
              <b className="airport-code">{asTicket(call)}</b>
              <span>
                {a} → {b}
                <small>{[airlineName(call), call].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function AirResults({
  legs,
  prefs,
  choose,
  view,
}: {
  legs: Leg[]
  prefs: Prefs
  choose: (l: Leg) => void
  view: (l: Leg) => void
}) {
  const [all, setAll] = useState(false)
  const dayChange = (l: Leg) => {
    const days = dayDifference(localDate(startOf(l), l.from.zone), localDate(endOf(l), l.to.zone))
    return days ? ' ' + (days > 0 ? '+' : '') + days + 'd' : ''
  }
  return (
    <div className="air-results stack-sm">
      <strong>{legs.length > 1 ? 'Choose your route' : 'Suggested route'}</strong>
      {(all ? legs : legs.slice(0, 6)).map((l, i) => (
        <button
          type="button"
          className="result"
          key={i}
          onMouseEnter={() => view(l)}
          onFocus={() => view(l)}
          onClick={() => choose(l)}
        >
          <div className="stack-sm">
            <div className="flight-label">
              <strong>{routeTitle([l])}</strong>{' '}
              <b>
                {l.source === 'recorded' ? 'Recorded' : !l.evidence ? 'Modelled path' : 'Estimate'}
              </b>
            </div>
            <span>
              {clock(startOf(l), l.from.zone, prefs.twelve)} –{' '}
              {clock(endOf(l), l.to.zone, prefs.twelve)}
              {dayChange(l)} · {duration(endOf(l) - startOf(l))}
            </span>
            <small>
              {dateLabel(startOf(l), l.from.zone, true)} · {l.timing?.call ?? l.evidence?.callsign}
              {l.source === 'forecast' &&
                l.evidence &&
                ' · ' + l.evidence.n + ' track' + (l.evidence.n === 1 ? '' : 's')}
            </small>
            {l.evidence?.proxy && <small>Similar route · {l.evidence.callsign}</small>}
            {l.timing && (
              <small>
                {l.timing.kind === 'dated'
                  ? 'Observed endpoint times'
                  : l.timing.n +
                    ' historical departure' +
                    (l.timing.n === 1 ? '' : 's') +
                    (l.timing.kind === 'seasonal' ? ' · same season' : '') +
                    ' · through ' +
                    l.timing.lastDate}
              </small>
            )}
          </div>
          <ChevronRight size={17} />
        </button>
      ))}
      {legs.length > 6 && (
        <button className="text-btn" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + legs.length + ' results'}
        </button>
      )}
      <p className="hint">
        Times are local to each airport. Estimates use historical paths. Confirm your flight and
        dates before travelling.
      </p>
    </div>
  )
}

export function Flight({
  prefs,
  previous,
  onReview,
  onMap,
  onPreview,
  onPins,
  previewSequence,
  onSequence,
}: EntryProps & { previewSequence: (legs: Leg[]) => void; onSequence: (legs: Leg[]) => void }) {
  const [mode, setMode] = useState<'number' | 'pair' | 'sequence'>('number')
  const [number, setNumber] = useState('')
  const [from, setFrom] = useState<Place | undefined>(() => previous?.to)
  const [to, setTo] = useState<Place>()
  const [when, setWhen] = useState(() =>
    stamp(nextStart(previous), previous?.to.zone ?? prefs.place.zone),
  )
  const [end, setEnd] = useState<Stamp>()
  const [cruise, setCruise] = useState(10972.8)
  const [items, setItems] = useState<Leg[]>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [onlineHint, setOnlineHint] = useState('')
  const [hints, setHints] = useState<Service[]>([])
  const [remote, setRemote] = useState(false)
  const directory = useDirectory()
  const online = useOnline()
  const request = useRef<AbortController | null>(null)
  const flightDate = when.date
  const pair = mode === 'pair'
  const manual = pair && from && to
  const comparison = !pair && items?.length === 1 && !items[0].evidence ? items[0] : undefined
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  const clear = () => {
    request.current?.abort()
    setBusy('')
    setNotice('')
    setOnlineHint('')
    setHints([])
    setItems(undefined)
    setRemote(false)
    onPreview(undefined)
  }
  useEffect(() => {
    onPins(pair ? [from, to].filter((x): x is Place => !!x) : [])
  }, [mode, from, to])
  useEffect(() => {
    onMap(
      pair
        ? (p) => {
            const point = directory?.nearestAirport(p, 12) ?? asPlace(p)
            if (!from) depart(point)
            else arrive(point)
          }
        : undefined,
    )
    return () => onMap(undefined)
  }, [mode, directory, from, to, when])
  function depart(p?: Place) {
    clear()
    setFrom(p)
    if (p)
      setWhen((s) =>
        previous ? stamp(nextStart(previous), p.zone) : { ...s, zone: p.zone, late: false },
      )
    setEnd(undefined)
  }
  function arrive(p?: Place) {
    clear()
    setTo(p)
    setEnd(undefined)
  }
  function pairMode() {
    const leg = items?.[0]
    if (leg) {
      setFrom(leg.from)
      setTo(leg.to)
      setWhen(stamp(startOf(leg), leg.from.zone))
      setEnd(stamp(endOf(leg), leg.to.zone))
    }
    clear()
    setMode('pair')
  }
  function chooseRoute([, a, b]: Service) {
    const origin = directory?.airport(a)
    const destination = directory?.airport(b)
    if (!origin || !destination) return
    clear()
    setMode('pair')
    setFrom(origin)
    setTo(destination)
    setWhen({ ...when, zone: origin.zone, late: false })
    setEnd(undefined)
  }
  let expected: Stamp | undefined
  if (manual) {
    try {
      expected = stamp(realTime(when) + estimateAirDuration(from, to) * MIN, to.zone)
    } catch {
      /* waiting for valid date */
    }
  }
  const goManual = () => {
    if (!manual || !(end || expected)) return
    try {
      const start = realTime(when),
        finish = realTime((end || expected)!)
      if (finish - start > 48 * HOUR)
        throw new Error('Check the local dates. For flights over two days, add multiple segments.')
      onReview(greatCircleFlight(from, to, start, finish, cruise, number.trim() || undefined))
    } catch (e) {
      setNotice(errorText(e))
    }
  }
  async function search(code: string, extended = false) {
    clear()
    const c = (request.current = new AbortController())
    try {
      if (!flightDate || !/^\d{4}-\d{2}-\d{2}$/.test(flightDate))
        throw new Error('Choose a local departure date.')
      if (!pair && !code.trim())
        throw new Error('Enter the operating flight number or search by airports.')
      if (pair && (!from || !to))
        throw new Error('Select your departure and arrival airports first.')
      const query = {
        number: pair ? '' : code,
        date: flightDate,
        from: pair ? from : undefined,
        to: pair ? to : undefined,
      }
      setBusy('Checking flight history')
      const { legs, routes, notice, onlineHint, remote } = await findFlights(query, {
        signal: c.signal,
        online,
        extended,
        onRemote: () => setBusy('Checking the online archive'),
      })
      if (c.signal.aborted) return
      setRemote(remote)
      setOnlineHint(onlineHint)
      setNotice(notice)
      setHints(routes)
      setItems(legs)
      onPreview(legs[0])
    } catch (e) {
      if (!c.signal.aborted) setNotice(errorText(e))
    } finally {
      if (!c.signal.aborted) setBusy('')
    }
  }
  return (
    <div className="form-stack">
      <Tabs
        active={mode}
        onChange={(v) => {
          if (v === mode) return
          previewSequence([])
          if (v === 'pair') pairMode()
          else {
            clear()
            setMode(v)
          }
        }}
        aria="Find a flight"
        items={{ number: 'Flight number', pair: 'Airports', sequence: 'Multi-city' }}
      />
      {mode === 'sequence' ? (
        <FlightSequence
          previous={previous}
          prefs={prefs}
          initial={{ number, date: flightDate }}
          onUse={onSequence}
          onPreview={previewSequence}
        />
      ) : (
        <>
          {pair ? (
            <div className="endpoints">
              <PlaceSearch
                air
                label="From"
                selected={from}
                onSelect={depart}
                clear={() => depart()}
              />
              <button
                title="Swap airports"
                aria-label="Swap airports"
                className="swap"
                onClick={() => {
                  depart(to)
                  arrive(from)
                }}
              >
                <ArrowUpDown size={16} />
              </button>
              <PlaceSearch air label="To" selected={to} onSelect={arrive} clear={() => arrive()} />
            </div>
          ) : (
            <AutoComplete
              value={number}
              set={(v) => {
                clear()
                setNumber(v)
              }}
              search={(v) => void search(v)}
            />
          )}
          <label className="form-field">
            <span>Departure date</span>
            <input
              type="date"
              aria-label="Departure date"
              value={flightDate}
              onChange={(e) => {
                clear()
                setWhen({ ...when, date: e.target.value })
                setEnd(undefined)
              }}
            />
            <small>Use the date at your departure airport.</small>
          </label>
          {busy ? (
            <button className="secondary" onClick={() => clear()}>
              <Wait>{busy}</Wait> · Cancel
            </button>
          ) : (
            <button className="primary" onClick={() => void search(number)}>
              <Search size={16} />
              {pair ? 'Find similar flights' : 'Find flight'}
            </button>
          )}
          {items && !!items.length && (
            <AirResults legs={items} prefs={prefs} choose={onReview} view={onPreview} />
          )}
          {notice && <Notice>{notice}</Notice>}
          {!!hints.length && (
            <div className="examples">
              <small>Possible routes · dates unconfirmed</small>
              {hints.map(([code, a, b, n]) => (
                <button key={a + b} onClick={() => chooseRoute([code, a, b, n])}>
                  {a} → {b} <span>Use these airports</span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
          {comparison && (
            <CompareFlights
              number={number}
              date={flightDate}
              from={comparison.from}
              to={comparison.to}
              twelve={prefs.twelve}
              onUse={onReview}
              onPreview={onPreview}
            />
          )}
          {hints.length === 1 && directory && (
            <CompareFlights
              number={number}
              date={flightDate}
              from={directory.airport(hints[0][1])!}
              to={directory.airport(hints[0][2])!}
              twelve={prefs.twelve}
              onUse={onReview}
              onPreview={onPreview}
            />
          )}
          {onlineHint && <small>{onlineHint}</small>}
          {online && items && !remote && (
            <button className="text-btn" onClick={() => void search(number, true)}>
              <Cloud size={16} />
              Check online history too
            </button>
          )}
          {items && !pair && (
            <button className="secondary" onClick={pairMode}>
              Enter airports & times <ArrowRight size={16} />
            </button>
          )}
          {!items && !busy && !pair && (
            <div className="examples">
              <small>Try a route</small>
              {['LH400', 'EK1', 'SQ25'].map((v, i) => (
                <button
                  key={v}
                  onClick={() => {
                    setNumber(v)
                    void search(v)
                  }}
                >
                  {v} <span>{['FRA → JFK', 'DXB → LHR', 'JFK → FRA → SIN'][i]}</span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
          {manual && (
            <details className="settings-group" open={items?.length === 0 || !online || undefined}>
              <summary>
                Enter flight times & altitude
                <ChevronDown className="arrow" size={16} />
              </summary>
              <div className="form-stack">
                <p className="hint">
                  Estimate a great-circle flight with a climb and descent between these airports.
                </p>
                <DateTime
                  title="Takeoff"
                  timeOnly
                  value={when}
                  onChange={(v) => {
                    setWhen(v)
                    setFrom({ ...from, zone: v.zone })
                    setEnd(undefined)
                    clear()
                  }}
                />
                {(end || expected) && (
                  <DateTime
                    title="Landing"
                    value={(end || expected)!}
                    onChange={(v) => {
                      setEnd(v)
                      setTo({ ...to, zone: v.zone })
                      clear()
                    }}
                  />
                )}
                <Numeric
                  label="Cruise altitude above sea level"
                  unit={prefs.feet ? 'ft' : 'm'}
                  value={toShown(cruise, prefs.feet)}
                  min={1}
                  max={Number.MAX_SAFE_INTEGER}
                  onChange={(v) => setCruise(v * units(prefs.feet))}
                />
                <button className="secondary" disabled={!expected} onClick={goManual}>
                  Use modelled flight <ArrowRight size={17} />
                </button>
              </div>
            </details>
          )}
          {!pair && number && asCallsign(number) !== number && (
            <small>Matching callsign · {asCallsign(number)}</small>
          )}
          <p className="hint">
            History from{' '}
            <a href="https://adsb.lol" target="_blank" rel="noreferrer">
              adsb.lol
            </a>
            , 13–19 July and 16–22 Dec 2026. Times from{' '}
            <a
              href="https://github.com/MrAirspace/aircraft-flight-schedules"
              target="_blank"
              rel="noreferrer"
            >
              MrAirspace
            </a>
            , Jan 2024 to Sep 2026.{' '}
            {online
              ? 'For missing or past flights, Safar also checks adsb.aero by flight number or airports and date.'
              : 'Offline searches use downloaded tracks.'}{' '}
            Codeshares and schedules can change.
          </p>
        </>
      )}
    </div>
  )
}
