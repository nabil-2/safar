import { useState } from 'react'
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  Clock3,
  Mountain,
  Plus,
} from 'lucide-react'
import { MIN } from '../astro/math'
import {
  candidates,
  clock,
  dateLabel,
  duration,
  instant,
  localClock,
  localDate,
  zoneLabel,
} from '../geo/time'
import { endOf, retime, shortName, startOf } from '../travel/path'
import { retimedForecast } from '../travel/forecast'
import { airlineName } from '../travel/archive'
import { type Leg, modeNames } from '../travel/types'
import type { Prefs } from '../storage/local'
import { errorText, km, markHeight, modeIcons, Notice } from './common'
import { TimeZoneSelect } from './Location'

export const sourceLabels: Record<Leg['source'], string> = {
  recorded: 'Recorded flight',
  forecast: 'Estimated flight',
  airports: 'Modelled flight',
  osrm: 'Driving route',
  railway: 'Rail route',
  waypoints: 'Between stops',
  import: 'Imported track',
  wait: 'Layover',
}
export const routeTitle = (legs: Leg[]) =>
  legs.length ? shortName(legs[0].from) + ' → ' + shortName(legs.at(-1)!.to) : ''
export function displayName(leg: Leg) {
  if (leg.mode === 'layover') return 'Layover in ' + shortName(leg.from)
  return [leg.mode === 'flight' ? leg.label : null, routeTitle([leg])].filter(Boolean).join(' · ')
}
export function legHeight(leg: Leg) {
  return leg.points.reduce((best, p) => Math.max(best, p.altitude), -Infinity)
}

export function LegInfo({ leg, prefs }: { leg: Leg; prefs: Prefs }) {
  const e = leg.evidence
  const timing = leg.timing
  const gap = e?.gapCount ?? 0
  const spread = timing ? timing.departureSpread : e?.departureSpread
  return (
    <div className="leg-info">
      <div className="metrics">
        <span>
          <Clock3 size={15} />
          {duration(endOf(leg) - startOf(leg))}
        </span>
        <span>{km(leg.km ?? 0)}</span>
        <span title="Maximum altitude above sea level">
          <Mountain size={16} />
          Max {markHeight(legHeight(leg), prefs.feet)}
        </span>
      </div>
      {leg.notes?.map((text, i) => (
        <p key={i} className="hint">
          {text}
        </p>
      ))}
      {spread != null && leg.source !== 'recorded' && (
        <p className="hint">
          Half of the past departures were within {Math.max(1, spread)} min of the median local
          time. Schedule changes and delays can be much larger.
        </p>
      )}
      {timing && (
        <details className="evidence">
          <summary>
            {timing.kind === 'dated'
              ? 'Observed times · ' + timing.firstDate
              : (timing.kind === 'seasonal'
                  ? 'Same season'
                  : timing.kind === 'recent'
                    ? 'Recent history'
                    : 'Later observations') +
                ' · ' +
                timing.n +
                ' flight' +
                (timing.n === 1 ? '' : 's')}
            <ChevronDown size={16} className="arrow" />
          </summary>
          <div className="prose">
            <p>
              {timing.call} · {timing.firstDate}
              {timing.lastDate !== timing.firstDate ? ' to ' + timing.lastDate : ''}.{' '}
              {timing.kind === 'dated' ? 'Observed endpoints' : 'Typical airborne times'} ·{' '}
              {clock(timing.departure, leg.from.zone, prefs.twelve)} –{' '}
              {clock(timing.departure + timing.durationMinutes * MIN, leg.to.zone, prefs.twelve)}.
              Local airport clocks.
            </p>
            {timing.kind !== 'dated' && (
              <p>
                Median duration {duration(timing.durationMinutes * MIN)}. Range{' '}
                {duration(timing.minMinutes * MIN)} – {duration(timing.maxMinutes * MIN)}.{' '}
                {timing.excluded} timing outliers excluded.
              </p>
            )}
            <p>
              These are first and last positions near the airports, rounded to minutes. Carrier
              schedules and gate times can differ. The path is calculated separately.
            </p>
            <p>
              Times from{' '}
              <a
                target="_blank"
                rel="noreferrer"
                href="https://github.com/MrAirspace/aircraft-flight-schedules"
              >
                MrAirspace
              </a>{' '}
              using adsb.lol ·{' '}
              <a
                target="_blank"
                rel="noreferrer"
                href="https://opendatacommons.org/licenses/odbl/1-0/"
              >
                ODbL 1.0
              </a>
            </p>
          </div>
        </details>
      )}
      {e && (
        <details className="evidence">
          <summary>
            Track details · {e.n} flight{e.n === 1 ? '' : 's'}
            {gap ? ' · ' + duration(e.gapMinutes * MIN) + ' in gaps' : ''}
            <ChevronDown size={16} className="arrow" />
          </summary>
          <div className="prose">
            <p>
              Representative track from {e.date} · {e.callsign}
              {airlineName(e.callsign) ? ' · ' + airlineName(e.callsign) : ''}
            </p>
            <p>
              Based on {e.observations.join(', ')}.{' '}
              {e.n > 1 && (
                <>
                  Median duration {duration(e.medianMinutes * MIN)}. Range{' '}
                  {duration(e.minMinutes * MIN)} – {duration(e.maxMinutes * MIN)}.{' '}
                </>
              )}
              {e.rejected} tracks excluded, {e.dropped} unusable samples on the selected track.
            </p>
            <p>
              {gap
                ? gap + ' reception gap' + (gap === 1 ? '' : 's') + ' interpolated.'
                : 'No flagged reception gaps.'}{' '}
              Flight positions, barometric heights and airport matches are approximate.
            </p>
            {!!e.borrowedMinutes && (
              <p>
                Height for {duration(e.borrowedMinutes * MIN)} of missing coverage uses observations
                from {e.donorDates?.join(', ')}.
              </p>
            )}
            {!!e.modelledMinutes && (
              <p>
                Height for {duration(e.modelledMinutes * MIN)} of missing coverage uses a modelled
                flight profile.
              </p>
            )}
            <p>
              Data from{' '}
              <a target="_blank" rel="noreferrer" href={'https://' + e.archive}>
                {e.archive}
              </a>{' '}
              ·{' '}
              <a
                href="https://opendatacommons.org/licenses/odbl/1-0/"
                rel="noreferrer"
                target="_blank"
              >
                ODbL 1.0
              </a>
            </p>
          </div>
        </details>
      )}
    </div>
  )
}

export interface Stamp {
  date: string
  clock: string
  zone: string
  late: boolean
}
export function stamp(t: number, zone: string): Stamp {
  const date = localDate(t, zone),
    clock = localClock(t, zone)
  const late = (candidates(date, clock, zone)[1] ?? Infinity) <= t
  return { date, clock, zone, late }
}
export const realTime = (s: Stamp) => instant(s.date, s.clock, s.zone, s.late)
export function DateTime({
  title,
  value,
  onChange,
  zoneEdit = true,
  timeOnly = false,
}: {
  title: string
  value: Stamp
  onChange: (s: Stamp) => void
  zoneEdit?: boolean
  timeOnly?: boolean
}) {
  const [edit, setEdit] = useState(false)
  const times = candidates(value.date, value.clock, value.zone)
  const text =
    value.zone.replace(/_/g, ' ') +
    (times.length === 1 ? ' · ' + zoneLabel(times[0], value.zone) : '')
  return (
    <div className="date-time">
      <div className="split">
        <strong>{title}</strong>
        {zoneEdit ? (
          <button type="button" className="zone-link" onClick={() => setEdit(!edit)}>
            {text} <ChevronDown size={14} />
          </button>
        ) : (
          <small>{text}</small>
        )}
      </div>
      {edit && (
        <TimeZoneSelect
          label={title + ' time zone'}
          value={value.zone}
          onChange={(zone) => onChange({ ...value, zone })}
        />
      )}
      <div className="stamp-fields">
        {timeOnly ? (
          <small>{value.date}</small>
        ) : (
          <input
            type="date"
            required
            aria-label={title + ' date'}
            value={value.date}
            onChange={(e) => onChange({ ...value, date: e.target.value, late: false })}
          />
        )}
        <input
          type="time"
          required
          aria-label={title + ' time'}
          value={value.clock}
          onChange={(e) => onChange({ ...value, clock: e.target.value, late: false })}
        />
      </div>
      {value.date && value.clock && !times.length && (
        <small className="danger">That local time is skipped. Choose another time.</small>
      )}
      {times.length > 1 && (
        <label className="form-field">
          <span>This time occurs twice</span>
          <select
            value={value.late ? '1' : '0'}
            onChange={(e) => onChange({ ...value, late: e.target.value === '1' })}
          >
            {times.map((t, i) => (
              <option value={i} key={t}>
                {i === 0 ? 'Earlier' : 'Later'} · {zoneLabel(t, value.zone)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

export function LegLine({ leg, prefs }: { leg: Leg; prefs: Prefs }) {
  const Icon = modeIcons[leg.mode]
  return (
    <div className="leg-line">
      <div className="method-icon">
        <Icon size={18} />
      </div>
      <div>
        <strong>{displayName(leg)}</strong>
        <small>
          {dateLabel(startOf(leg), leg.from.zone)} ·{' '}
          {clock(startOf(leg), leg.from.zone, prefs.twelve)} –{' '}
          {clock(endOf(leg), leg.to.zone, prefs.twelve)} · {duration(endOf(leg) - startOf(leg))}
        </small>
      </div>
    </div>
  )
}

interface ReviewProps {
  leg: Leg
  prefs: Prefs
  editing: boolean
  error: string
  onBack: () => void
  onUse: (l: Leg, more: boolean) => void
}
export function LegReview({ leg, prefs, editing, error, onUse, onBack }: ReviewProps) {
  const [start, setStart] = useState(() => stamp(startOf(leg), leg.from.zone))
  const [end, setEnd] = useState(() => stamp(endOf(leg), leg.to.zone))
  const [changed, setChanged] = useState(false)
  const [message, setMessage] = useState('')
  const [label, setLabel] = useState(leg.label ?? '')
  const Icon = modeIcons[leg.mode]
  const [a, b] = [start, end].map((s) => candidates(s.date, s.clock, s.zone)[+s.late])
  const keepStart = (v: Stamp) => {
    setStart(v)
    const t = candidates(v.date, v.clock, v.zone)[+v.late]
    if (!changed && t != null) setEnd(stamp(t + endOf(leg) - startOf(leg), end.zone))
  }
  function apply(more: boolean) {
    try {
      const from = { ...leg.from, zone: start.zone }
      const to = { ...leg.to, zone: end.zone }
      const first = realTime(start),
        last = realTime(end)
      const same =
        Math.floor(startOf(leg) / MIN) === first / MIN &&
        Math.floor(endOf(leg) / MIN) === last / MIN
      const result = same ? leg : retimedForecast(retime(leg, first, last))
      onUse({ ...result, from, to, label: label.trim() || undefined }, more)
    } catch (e) {
      setMessage(errorText(e))
    }
  }
  return (
    <div className="form-stack">
      <div className="split">
        <button type="button" onClick={onBack} className="text-btn">
          <ChevronLeft size={16} />
          {editing ? 'Cancel edit' : 'Back to search'}
        </button>
        <span className="chip">{sourceLabels[leg.source]}</span>
      </div>
      <div>
        <h2 className="route-heading">
          <Icon size={21} />
          {routeTitle([leg])}
        </h2>
        <p className="hint">
          {[
            leg.label,
            modeNames[leg.mode],
            (leg.evidence || leg.timing) && airlineName(leg.timing?.call ?? leg.evidence!.callsign),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {leg.mode === 'flight' && (
        <small>
          {leg.from.name} → {leg.to.name}
        </small>
      )}
      <LegInfo leg={leg} prefs={prefs} />
      <div className="line-title">
        <CalendarClock size={17} />
        Check local times
      </div>
      <DateTime title="Departure" value={start} onChange={keepStart} />
      <DateTime
        title="Arrival"
        value={end}
        onChange={(v) => {
          setEnd(v)
          setChanged(true)
        }}
      />
      {a != null &&
        b != null &&
        (b > a ? (
          <small>Travel time · {duration(b - a)}. Changing times scales the route to fit.</small>
        ) : (
          <Notice kind="bad">Arrival must be after departure. Check both local dates.</Notice>
        ))}
      {leg.mode === 'flight' && (
        <label className="form-field">
          <span>Flight label</span>
          <input
            aria-label="Flight label"
            value={label}
            maxLength={50}
            placeholder="Optional"
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      )}
      {(message || error) && <Notice kind="bad">{message || error}</Notice>}
      <button className="primary" onClick={() => apply(false)}>
        {editing ? 'Update leg' : 'See prayer times'}
        <ArrowRight size={17} />
      </button>
      {!editing && (
        <button className="secondary" onClick={() => apply(true)}>
          <Plus size={17} />
          Add another leg
        </button>
      )}
    </div>
  )
}
