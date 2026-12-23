import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Route } from 'lucide-react'
import { HOUR, MIN } from '../astro/math'
import { clock, dayDifference, duration, localDate } from '../geo/time'
import { endOf, estimateAirDuration, greatCircleFlight, retime, startOf } from '../travel/path'
import { asCallsign } from '../travel/archive'
import { retimedForecast } from '../travel/forecast'
import { findFlights, ticketAlternatives } from '../travel/findFlights'
import type { Service } from '../travel/services'
import type { Leg, Place } from '../travel/types'
import type { Directory } from '../geo/places'
import { Modal, Notice, Numeric, errorText, useOnline, Wait } from './common'
import { DateTime, stamp, realTime, type Stamp } from './Leg'
import { PlaceSearch, toShown, units } from './Location'

interface PairProps {
  number: string
  from: Place
  to: Place
  date: string
  twelve: boolean
  onUse: (l: Leg) => void
  onPreview?: (l: Leg) => void
}
export function CompareFlights({ number, from, to, date, twelve, onUse, onPreview }: PairProps) {
  const [results, setResults] = useState<Leg[]>()
  const [hint, setHint] = useState('')
  const [busy, setBusy] = useState(false)
  const online = useOnline()
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    setResults(undefined)
    setHint('')
    setBusy(false)
    return () => request.current?.abort()
  }, [from.code, to.code, date, number])
  const operator = asCallsign(number).slice(0, 3)
  const pair = from.code + ' → ' + to.code
  async function search() {
    const c = (request.current = new AbortController())
    setBusy(true)
    setHint('')
    try {
      const { legs, onlineHint } = await findFlights(
        { number: '', from, to, date, preferAirline: operator },
        { online, signal: c.signal },
      )
      if (c.signal.aborted) return
      const matches = ticketAlternatives(legs, number, from, to)
      setResults(matches)
      setHint(
        matches.length
          ? onlineHint
          : 'No comparable tracks available. You can enter the times and use a modelled flight.',
      )
    } catch (e) {
      if (!c.signal.aborted) setHint(errorText(e))
    } finally {
      if (!c.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="stack-sm">
      {busy ? (
        <button
          className="secondary"
          type="button"
          onClick={() => {
            request.current?.abort()
            setBusy(false)
          }}
        >
          <Wait>Finding paths</Wait> · Cancel
        </button>
      ) : !!results?.length ? (
        <>
          <div className="split">
            <strong>{pair} · Similar flights</strong>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setResults(undefined)
                setHint('')
              }}
            >
              Hide
            </button>
          </div>
          <small>
            Compare local times with your ticket. These callsigns can belong to other flights.
            Choose a path and edit both times.
          </small>
          {results.map((leg, i) => {
            const e = leg.evidence!
            const days = dayDifference(
              localDate(startOf(leg), leg.from.zone),
              localDate(endOf(leg), leg.to.zone),
            )
            return (
              <button
                type="button"
                className="result"
                key={i}
                onMouseEnter={() => onPreview?.(leg)}
                onFocus={() => onPreview?.(leg)}
                onClick={() => onUse(leg)}
              >
                <div className="stack-sm">
                  <div className="flight-label">
                    <strong>{e.callsign}</strong>
                    <b>{e.callsign.startsWith(operator) ? 'Same airline' : 'Other airline'}</b>
                  </div>
                  <span>
                    {clock(startOf(leg), leg.from.zone, twelve)} –{' '}
                    {clock(endOf(leg), leg.to.zone, twelve)}
                    {days ? ' ' + (days > 0 ? '+' : '') + days + 'd' : ''} ·{' '}
                    {duration(endOf(leg) - startOf(leg))}
                  </span>
                  <small>
                    {e.n} track{e.n === 1 ? '' : 's'} · {e.date} · {e.archive}
                  </small>
                </div>
                <ChevronRight size={17} />
              </button>
            )
          })}
        </>
      ) : (
        <button type="button" className="text-btn" disabled={!date} onClick={() => void search()}>
          <Route size={16} />
          Compare flights on {pair}
        </button>
      )}
      {hint && <small>{hint}</small>}
    </div>
  )
}

interface Props {
  number: string
  date: string
  dir: Directory
  routes: Service[]
  feet: boolean
  twelve: boolean
  onUse: (leg: Leg) => void
  onClose: () => void
}
/** Keep a multi-leg search intact even if one ticket has no history. */
export function FlightDetails({ number, date, dir, routes, feet, twelve, onUse, onClose }: Props) {
  const hint = routes[0]
  const [from, setFrom] = useState<Place | undefined>(() => dir.airport(hint?.[1]) ?? undefined)
  const [to, setTo] = useState<Place | undefined>(() => dir.airport(hint?.[2]) ?? undefined)
  const [start, setStart] = useState<Stamp>({
    date,
    clock: '',
    zone: from?.zone ?? 'UTC',
    late: false,
  })
  const [end, setEnd] = useState<Stamp>()
  const [height, setHeight] = useState(10972.8)
  const [path, setPath] = useState<Leg>()
  const [error, setError] = useState('')
  function changePorts(origin?: Place, destination?: Place) {
    setPath(undefined)
    setFrom(origin)
    setTo(destination)
    setStart((s) => ({ ...s, zone: origin?.zone ?? 'UTC', late: false }))
    setEnd(undefined)
    setError('')
  }
  let arrival = end
  if (from && to && start.clock && !arrival) {
    try {
      arrival = stamp(
        realTime(start) +
          (path ? endOf(path) - startOf(path) : estimateAirDuration(from, to) * MIN),
        to.zone,
      )
    } catch {
      /* Clock may be in a spring-forward gap. */
    }
  }
  function apply() {
    if (!from || !to || !arrival) return
    try {
      const a = realTime(start),
        b = realTime(arrival)
      if (b - a > 48 * HOUR)
        throw new Error('Check the local dates. Split flights longer than two days into legs.')
      onUse(
        path
          ? retimedForecast(retime(path, a, b))
          : greatCircleFlight(from, to, a, b, height, number.trim()),
      )
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <Modal
      title={'Enter details for ' + number}
      onClose={onClose}
      footer={
        <button
          className="primary"
          disabled={!arrival || !from || !to || !start.clock}
          onClick={apply}
        >
          Use these details
        </button>
      }
    >
      <p>
        There are no usable times for this search. Check the airports and enter local times from
        your ticket. Compare historical paths or use a great-circle estimate.
      </p>
      {routes.length > 0 && (
        <div className="stack-sm">
          {routes.length > 1 ? (
            <label className="form-field">
              <span>Historical routes · dates unconfirmed</span>
              <select
                value={routes.findIndex(([, a, b]) => a === from?.code && b === to?.code)}
                onChange={(e) => {
                  const route = routes[Number(e.target.value)]
                  if (route)
                    changePorts(
                      dir.airport(route[1]) ?? undefined,
                      dir.airport(route[2]) ?? undefined,
                    )
                }}
              >
                <option disabled value={-1}>
                  Choose a route
                </option>
                {routes.map(([, a, b], n) => (
                  <option key={n} value={n}>
                    {a} → {b}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <small>These airports are a historical match. Check them against your ticket.</small>
          )}
        </div>
      )}
      <PlaceSearch
        air
        label="From"
        selected={from}
        onSelect={(v) => changePorts(v, to)}
        clear={() => changePorts(undefined, to)}
      />
      <PlaceSearch
        air
        label="To"
        selected={to}
        onSelect={(v) => changePorts(from, v)}
        clear={() => changePorts(from, undefined)}
      />
      {from && to && (
        <>
          {path ? (
            <div className="subpanel stack-sm">
              <strong>Path from {path.evidence?.callsign}</strong>
              <small>Estimated for {number}. Check the local times below.</small>
              <button type="button" className="text-btn" onClick={() => setPath(undefined)}>
                Change path
              </button>
            </div>
          ) : (
            from.code &&
            to.code && (
              <CompareFlights
                number={number}
                date={start.date}
                from={from}
                to={to}
                twelve={twelve}
                onUse={(leg) => {
                  setPath(leg)
                  if (!start.clock) {
                    setStart(stamp(startOf(leg), from.zone))
                    setEnd(stamp(endOf(leg), to.zone))
                  }
                }}
              />
            )
          )}
          <DateTime
            title="Takeoff"
            value={start}
            zoneEdit={false}
            onChange={(v) => {
              setStart(v)
              setEnd(undefined)
            }}
          />
          {arrival && (
            <>
              <DateTime title="Landing" value={arrival} zoneEdit={false} onChange={setEnd} />
              {!end && (
                <small>The predicted landing time is editable. Check the local arrival date.</small>
              )}
            </>
          )}
          {!path && (
            <Numeric
              label="Cruise altitude above sea level"
              unit={feet ? 'ft' : 'm'}
              value={toShown(height, feet)}
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              onChange={(v) => setHeight(v * units(feet))}
            />
          )}
        </>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
    </Modal>
  )
}
