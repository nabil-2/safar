import { useMemo, useState } from 'react'
import {
  ArrowDownUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Locate,
  LocateFixed,
  Mountain,
  Play,
  RotateCcw,
  Sun,
  Timer,
} from 'lucide-react'
import { clamp, MIN } from '../astro/math'
import { names } from '../astro/rules'
import { isEstimate, schedule } from '../astro/schedule'
import { solarPosition } from '../astro/sun'
import { coordinateText } from '../geo/geometry'
import { clock, dateLabel, duration, localDate, zoneLabel, stepOffset } from '../geo/time'
import { firstTime, lastTime, where } from '../travel/path'
import { aroundJourney, stopNote } from '../travel/around'
import { nearestOnTrip, travelCourse } from '../travel/course'
import { getPosition } from './Location'
import {
  eventZone,
  atZone,
  localNoon,
  modeChoices,
  nextCrossing,
  plannedStep,
  primaryEvent,
  timeline,
  type ClockMode,
} from '../travel/presentation'
import type { Journey, TrackPoint } from '../travel/types'
import type { Prefs } from '../storage/local'
import {
  basisLabel,
  markHeight,
  modeIcons,
  Notice,
  PrayerIcon,
  Wait,
  errorText,
  km,
} from './common'
import { CompassCard, DayList } from './Today'
import { displayName } from './Leg'

interface MarkerProps {
  journey: Journey
  prefs: Prefs
  at: number
  seek: (t: number) => void
  mode: ClockMode
}

function AroundTrip({
  journey,
  twelve,
  expanded,
}: {
  journey: Journey
  twelve: boolean
  expanded: boolean
}) {
  const stops = useMemo(() => aroundJourney(journey), [journey])
  return (
    <details className="nearby-times" open={expanded}>
      <summary>
        Before &amp; after the trip <ChevronDown className="arrow" size={16} />
      </summary>
      <p className="hint">{stopNote(stops.some((s) => s.airport))}</p>
      {stops.map(({ zone, name, label, prayer, sunrise, when }) => (
        <div className="nearby-stop" key={when}>
          <div>
            <strong>
              {prayer && (
                <>
                  <PrayerIcon event={prayer.key} />
                  {names[prayer.key]}{' '}
                  {isEstimate(prayer.basis) && <span className="estimated">Est.</span>} ·{' '}
                </>
              )}
              {name}
            </strong>
            <small>{label}</small>
            {sunrise && (
              <small>
                Sunrise {clock(sunrise.display, zone, twelve)} {zoneLabel(sunrise.display, zone)}
                {isEstimate(sunrise.basis) && ' · Est.'}
              </small>
            )}
            {prayer?.conflict && (
              <small className="warning">Overlapping times · check settings</small>
            )}
            {prayer?.skippedOffset && (
              <small className="warning">Offset skipped to keep times in order</small>
            )}
          </div>
          {prayer && (
            <div>
              <b>{clock(prayer.display, zone, twelve)}</b>
              <small>
                {dateLabel(prayer.display, zone)} · {zoneLabel(prayer.display, zone)}
              </small>
            </div>
          )}
        </div>
      ))}
    </details>
  )
}

export function Timeline({
  journey,
  prefs,
  at,
  seek,
  mode,
  onMode,
  full,
  toggle,
}: { onMode: (v: ClockMode) => void; full: boolean; toggle: () => void } & MarkerProps) {
  const { legs, events } = journey
  const lines = useMemo(() => timeline(legs, events, full), [legs, events, full])
  const start = firstTime(legs)
  const { twelve, feet } = prefs
  const count = events.filter((e) => primaryEvent(e.key)).length
  const hasPrayer = events.some(
    (e) => e.key !== 'sunrise' && primaryEvent(e.key) && e.direction === 'forward',
  )
  const uncertain = events.some((e) => e.direction !== 'forward')
  const [detail, setDetail] = useState(true)
  let current = ''
  return (
    <section className="panel timeline">
      <div className="timeline-head">
        <h2>Prayer timeline</h2>
        <label className="clock-select">
          <Clock3 size={15} />
          <select
            aria-label="Timeline time zone"
            value={mode}
            onChange={(e) => onMode(e.target.value as ClockMode)}
          >
            {(Object.keys(modeChoices) as ClockMode[]).map((k) => (
              <option key={k} value={k}>
                {modeChoices[k]}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <p className="timeline-intro">
        {mode === 'local'
          ? 'Clocks follow the route. Time zones at sea and near borders are approximate.'
          : 'Timeline in ' + eventZone(legs, mode, 'UTC').replace(/_/g, ' ') + '.'}{' '}
        Select an event to see its position.
      </p>
      {!count && !full && (
        <Notice>
          No prayer start or sunrise on this stretch. See the times before and after the trip below.
        </Notice>
      )}
      {uncertain && (
        <Notice>
          Reverse crossings and changes of calculation rule are flagged. Check their significance
          with a trusted scholar.
        </Notice>
      )}
      <div className="timeline-rows">
        {lines.map((r, i) => {
          const e = r.event,
            l = legs[r.leg],
            Icon = modeIcons[l.mode]
          const t = e ? e.display : r.t
          const zone = eventZone(legs, mode, r.zone)
          const date = localDate(t, zone)
          const title = current !== date
          current = date
          const active = Math.abs(r.t - at) < 1000
          const layover = legs[r.leg + 1]
          return (
            <div key={i}>
              {title && <div className="tl-date">{dateLabel(t, zone, true)}</div>}
              <button
                className={'tl-entry' + (e ? '' : ' endpoint') + (active ? ' selected' : '')}
                onClick={() => {
                  seek(r.t)
                  setDetail(!active || !detail)
                }}
                aria-pressed={active}
              >
                <span className="tl-time">
                  <b>{clock(t, zone, twelve)}</b>
                  <small>{zoneLabel(t, zone)}</small>
                </span>
                <span className="tl-icon">
                  {e ? <PrayerIcon event={e.key} /> : <Icon size={16} />}
                </span>
                <span className="tl-copy">
                  <strong>
                    {e ? names[e.key] : r.label}{' '}
                    {e && isEstimate(e.basis) && <span className="estimated">Est.</span>}
                  </strong>
                  <small>
                    {e
                      ? l.mode === 'layover'
                        ? r.label
                        : markHeight(e.point.altitude, feet) +
                          ' · ' +
                          duration(r.t - start) +
                          ' into trip'
                      : l.label || displayName(l)}
                  </small>
                  {e?.point.gap && <small className="warning">Interpolated position</small>}
                  {e?.conflict && (
                    <small className="warning">Overlapping times · check settings</small>
                  )}
                  {e?.skippedOffset && (
                    <small className="warning">Offset skipped to keep times in order</small>
                  )}
                  {e && e.direction !== 'forward' && (
                    <small className="warning">
                      <ArrowDownUp size={12} />{' '}
                      {e.direction === 'reverse' ? 'Reverse crossing' : 'Rule change'}
                    </small>
                  )}
                </span>
                <ChevronRight className="tl-arrow" size={14} />
              </button>
              {active && detail && e && (
                <div className="tl-detail">
                  <span>
                    {basisLabel[e.basis]} · {coordinateText(e.point)}
                  </span>
                  <span>
                    {clock(t, r.zone, twelve)} local · {clock(t, 'UTC', twelve)} UTC
                  </span>
                  {e.t !== e.display && (
                    <span>Unrounded time · {clock(e.t, 'UTC', twelve, true)} UTC</span>
                  )}
                  <span>
                    {r.label}
                    {e.point.gap ? ' · Coverage gap' : ''}
                  </span>
                </div>
              )}
              {r.end && layover?.mode === 'layover' && (
                <div className="tl-wait">
                  <Timer size={14} />
                  {duration(lastTime([layover]) - r.t)} layover
                </div>
              )}
            </div>
          )
        })}
      </div>
      <button className="more-btn" onClick={toggle} aria-expanded={full}>
        {full ? 'Show main times' : 'Show all crossings'}
        <ChevronDown size={15} className={full ? 'flip' : ''} />
      </button>
      <AroundTrip journey={journey} twelve={twelve} expanded={!hasPrayer} />
    </section>
  )
}

interface ElevationProps extends MarkerProps {
  point: TrackPoint
  live: boolean
  follow: (value: boolean) => void
  now: number
}
export function Elevation({
  journey,
  prefs,
  at,
  point,
  seek,
  mode,
  live,
  follow,
  now,
}: ElevationProps) {
  const { legs, events } = journey
  const start = firstTime(legs),
    end = lastTime(legs)
  const pct = (100 * (at - start)) / (end - start)
  const profile = useMemo(() => {
    const samples = Array.from(
      { length: 601 },
      (_, i) => where(legs, start + ((end - start) * i) / 600).point,
    )
    const high = Math.max(20, ...samples.map((p) => p.altitude))
    const low = Math.min(0, ...samples.map((p) => p.ground))
    const y = (alt: number) => 64 - (56 * (alt - low)) / (high - low)
    const line = (field: 'altitude' | 'ground') =>
      samples.map((p, i) => (i ? 'L' : 'M') + i + ',' + y(p[field]).toFixed(2)).join('')
    return { path: line('altitude'), ground: line('ground'), y }
  }, [legs, start, end])
  const { leg } = where(legs, at)
  // Selecting a prayer keeps the actual crossing on the altitude profile.
  // Label it with the same calendar minute as the map, reminders and timeline.
  const crossing =
    events.find((e) => e.t === at && primaryEvent(e.key)) ?? events.find((e) => e.t === at)
  const instant = crossing?.display ?? at
  const local = crossing?.zone ?? atZone(point, leg)
  const zone = eventZone(legs, mode, local)
  const t = clock(instant, zone, prefs.twelve)
  const inRange = now >= start && now <= end
  const next = nextCrossing(events, at)
  const jump = (t: number) => seek(clamp(t, start, end))
  return (
    <section className="elevation">
      <div className="split">
        <div className="selected-time">
          <strong>{t}</strong>
          <span>
            {crossing && names[crossing.key] + ' · '}
            {zoneLabel(instant, zone)} · {dateLabel(instant, zone)}
          </span>
        </div>
        <span className="current-height">
          <Mountain size={16} />
          {markHeight(point.altitude, prefs.feet)}
        </span>
      </div>
      <div className="profile" style={{ '--progress': pct + '%' } as React.CSSProperties}>
        <svg viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="wash" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity=".23" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity=".02" />
            </linearGradient>
          </defs>
          <path d={profile.path + ' L600,70 L0,70 Z'} fill="url(#wash)" />
          <path d={profile.ground + ' L600,70 L0,70 Z'} fill="var(--muted)" opacity=".23" />
          <path
            d={profile.path}
            stroke="var(--accent)"
            strokeWidth="2"
            fill="none"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {events
          .filter((e) => primaryEvent(e.key))
          .map((e, i) => (
            <i key={i} style={{ left: (100 * (e.t - start)) / (end - start) + '%' }} />
          ))}
        <div className="position">
          <b style={{ top: clamp((profile.y(point.altitude) / 70) * 100, 0, 100) + '%' }} />
        </div>
        <input
          type="range"
          min={start}
          max={end}
          step={1}
          aria-label="Position along journey"
          aria-valuetext={t + ', ' + markHeight(point.altitude, prefs.feet)}
          value={at}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              jump(at + (e.key === 'ArrowRight' ? 1 : -1) * MIN)
            }
          }}
          onChange={(e) => seek(e.target.valueAsNumber)}
        />
      </div>
      <div className="split rail-controls">
        <button onClick={() => seek(start)}>Departure</button>
        <div className="inline">
          <button
            className="tiny"
            title="Back one minute"
            aria-label="Back one minute"
            onClick={() => jump(at - MIN)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            {duration(at - start)} / {duration(end - start)}
          </span>
          <button
            className="tiny"
            title="Forward one minute"
            aria-label="Forward one minute"
            onClick={() => jump(at + MIN)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <button onClick={() => seek(end)}>Arrival</button>
      </div>
      <div className="split route-actions">
        {(!next || (!inRange && at === start)) && (
          <p className="hint">Drag the altitude chart or tap your route.</p>
        )}
        {next && (
          <button className="text-btn" onClick={() => seek(next.event.t)}>
            <PrayerIcon event={next.event.key} />
            {next.text}
            <ChevronRight size={14} />
          </button>
        )}
        {inRange && (
          <button className="text-btn" onClick={() => follow(!live)}>
            {live ? (
              <>
                <Play size={14} />
                Following now
              </>
            ) : (
              <>
                <RotateCcw size={14} />
                Jump to now
              </>
            )}
          </button>
        )}
      </div>
    </section>
  )
}

export function Position({
  journey,
  prefs,
  at,
  point,
  seek,
}: {
  journey: Journey
  prefs: Prefs
  at: number
  point: TrackPoint
  seek: (t: number) => void
}) {
  const [full, setFull] = useState(false)
  const [locating, setLocating] = useState(false)
  const [position, setPosition] = useState<{ at: number; description: string }>()
  const [issue, setIssue] = useState('')
  async function locate() {
    setLocating(true)
    setIssue('')
    setPosition(undefined)
    try {
      const { coords } = await getPosition()
      const nearby = nearestOnTrip(
        journey.legs,
        { lat: coords.latitude, lon: coords.longitude },
        Date.now(),
      )
      const diff = nearby.km < 1 ? Math.round(1000 * nearby.km) + ' m' : km(nearby.km)
      const accuracy = Number.isFinite(coords.accuracy)
        ? ' Reported accuracy ±' + Math.round(coords.accuracy) + ' m.'
        : ''
      setPosition({
        at: nearby.point.t,
        description:
          'Nearest planned point · ' +
          diff +
          ' from your location.' +
          accuracy +
          ' Times and altitude still follow your saved route.',
      })
      seek(nearby.point.t)
    } catch (e) {
      setIssue(errorText(e))
    } finally {
      setLocating(false)
    }
  }
  const { leg } = where(journey.legs, at)
  const step = plannedStep(leg, at)
  const zone = atZone(point, leg)
  const date = localDate(at, zone)
  const times = useMemo(
    () => schedule(point, localNoon(point, zone), journey.rules),
    [point, zone, journey.rules],
  )
  const sun = solarPosition(at, point)
  return (
    <>
      <section className="panel point-card">
        <div className="split">
          <h2>At this point</h2>
          <span className="chip">
            <Locate size={14} />
            {coordinateText(point, 3)}
          </span>
        </div>
        <p>
          {displayName(leg)} · {dateLabel(at, zone)} · {clock(at, zone, prefs.twelve, true)} local
        </p>
        <p className="hint">
          {zone.replace(/_/g, ' ')} · {zoneLabel(at, zone)}
        </p>
        <button
          type="button"
          className="text-btn find-route-point"
          onClick={() => void locate()}
          disabled={locating}
          title="Use device location once. The position stays on this device."
        >
          {locating ? (
            <Wait>Finding your position</Wait>
          ) : (
            <>
              <LocateFixed size={15} /> Find nearest point on route
            </>
          )}
        </button>
        {position && Math.abs(position.at - at) < 1 && <Notice>{position.description}</Notice>}
        {issue && <Notice kind="bad">{issue}</Notice>}
        {step && (
          <div className="planned-step">
            <div className="split">
              <small>{step.label}</small>
              <div className="inline">
                <button
                  type="button"
                  className="tiny"
                  aria-label="Previous road step"
                  disabled={!step.previous}
                  onClick={() => seek(step.previous!.t)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  className="tiny"
                  aria-label="Next road step"
                  disabled={!step.next}
                  onClick={() => seek(step.next!.t)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
            <button type="button" onClick={() => seek(step.current.t)}>
              <strong>{step.current.instruction}</strong>
              <small>
                {km(step.current.km)} · {stepOffset(step.current.t - firstTime(journey.legs))}
              </small>
            </button>
          </div>
        )}
        <div className="metrics">
          <span>Ground {markHeight(point.ground, prefs.feet)}</span>
          <span>Above ground {markHeight(point.altitude - point.ground, prefs.feet)}</span>
          <span>Horizon {markHeight(point.horizon, prefs.feet)}</span>
          <span>
            <Sun size={15} /> {sun.altitude.toFixed(1)}°
          </span>
        </div>
        {point.gap && (
          <p className="hint warning">
            Position and height are interpolated across a gap in the track.
          </p>
        )}
        <p className="hint">
          These local times assume you stay at this position and altitude all day. The timeline
          follows your movement.
        </p>
        <DayList
          times={times}
          rules={journey.rules}
          zone={zone}
          date={date}
          twelve={prefs.twelve}
        />
        <button className="more-btn" onClick={() => setFull(!full)} aria-expanded={full}>
          {full ? 'Hide additional times' : 'Show all local times'}
          <ChevronDown size={16} className={full ? 'flip' : ''} />
        </button>
        {full && (
          <DayList
            times={times}
            rules={journey.rules}
            zone={zone}
            date={date}
            twelve={prefs.twelve}
            full
          />
        )}
      </section>
      <CompassCard
        point={point}
        noon={times.transit.time!}
        zone={zone}
        twelve={prefs.twelve}
        course={travelCourse(leg, at)}
      />
    </>
  )
}
