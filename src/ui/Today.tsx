import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Mountain,
  SlidersHorizontal,
} from 'lucide-react'
import { DAY, MIN, type Coordinate } from '../astro/math'
import { relativeQibla } from '../travel/course'
import {
  mainKeys,
  methods,
  names,
  schools,
  type EventKey,
  type PrayerKey,
  type Rules,
} from '../astro/rules'
import { displayTime, isEstimate, schedule, type Times } from '../astro/schedule'
import { solarPosition } from '../astro/sun'
import { alignment, coordinateText, headingLabel, qibla } from '../geo/geometry'
import { country } from '../geo/places'
import {
  candidates,
  clock,
  dateLabel,
  dayDifference,
  fmt,
  hijriLabel,
  localDate,
  shiftDate,
  zoneLabel,
} from '../geo/time'
import type { Prefs } from '../storage/local'
import { basisLabel, countdown, km, markHeight, Modal, Notice, PrayerIcon, useNow } from './common'

const moreKeys: EventKey[] = [
  'imsak',
  'isfar',
  'ishraq',
  'dahwa',
  'istiwa',
  'transit',
  'asr1',
  'asr2',
  'isfirar',
  'sunset',
  'stars',
  'red',
  'white',
  'third',
  'half',
  'lastThird',
  'midnight',
]

function getNext(place: Prefs['place'], rules: Rules, now: number) {
  const events: { time: number; key: PrayerKey; estimate: boolean }[] = []
  for (const delta of [-1, 0, 1, 2]) {
    const all = schedule(place, now + delta * DAY, rules)
    for (const key of mainKeys) {
      if (key === 'sunrise') continue
      const time = displayTime(all, key, rules)
      if (time != null && time > now)
        events.push({ time, key, estimate: isEstimate(all[key].basis) })
    }
  }
  return events.sort((a, b) => a.time - b.time)[0]
}

export function CompassRose({ degrees, size = 132 }: { degrees: number | null; size?: number }) {
  return (
    <svg
      viewBox="0 0 152 152"
      className="compass-rose"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <circle cx="76" cy="76" r="73.75" stroke="var(--line)" strokeWidth="1.5" fill="var(--soft)" />
      {Array.from({ length: 72 }, (_, i) => (
        <path
          key={i}
          d={i % 3 === 0 ? 'M76 5.5v7' : 'M76 6v3'}
          transform={'rotate(' + i * 5 + ' 76 76)'}
          stroke={i % 3 === 0 ? 'var(--muted)' : 'var(--soft-line)'}
          strokeWidth={i % 3 === 0 ? 1.2 : 1}
        />
      ))}
      <circle cx="76" cy="76" r="42" stroke="var(--line)" strokeDasharray="1 4" fill="none" />
      {['N', 'E', 'S', 'W'].map((l, i) => (
        <text
          key={l}
          x={[76, 130, 76, 22][i]}
          y={[26, 80, 134, 80][i]}
          fontSize="11"
          fontWeight="650"
          fill={i ? 'var(--muted)' : 'var(--accent)'}
          textAnchor="middle"
        >
          {l}
        </text>
      ))}
      {degrees != null && (
        <g transform={'rotate(' + degrees + ' 76 76)'}>
          <path d="M76 19 88 77 76 69 64 77Z" fill="var(--accent)" />
          <path d="M76 19 76 69 64 77Z" fill="var(--accent-deep)" />
          <path d="M76 132 64 77 76 85 88 77Z" fill="var(--soft-line)" />
          <path d="M76 132 76 85 88 77Z" fill="var(--line)" />
          <circle cx="76" cy="7" r="4" fill="var(--gold)" />
        </g>
      )}
      <circle cx="76" cy="76" r="7" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
      <circle cx="76" cy="76" r="3" fill="var(--gold)" />
    </svg>
  )
}

export function CompassCard({
  point,
  noon,
  zone,
  twelve,
  course = null,
}: {
  point: Coordinate
  noon: number
  zone: string
  twelve: boolean
  course?: number | null
}) {
  const [detail, show] = useState(false)
  const { km: dist, degrees } = qibla(point)
  const relative = relativeQibla(degrees, course)
  const display =
    degrees == null ? 'Undefined' : (Math.round(degrees) % 360) + '° ' + headingLabel(degrees)
  const sunTime = useMemo(() => (detail ? alignment(point, noon) : null), [point, noon, detail])
  return (
    <>
      <button className="panel compass-card" onClick={() => show(true)} title="Open Qibla compass">
        <div className="compass-text">
          <h2>Qibla direction</h2>
          <strong>
            {display}
            <ArrowUpRight size={17} />
          </strong>
          <p>{relative ?? km(dist) + ' to Makkah'}</p>
        </div>
        <CompassRose degrees={degrees} />
      </button>
      {detail && (
        <Modal title="Qibla direction" subtitle={coordinateText(point)} onClose={() => show(false)}>
          <div className="compass-large">
            <CompassRose degrees={degrees} size={240} />
            <h2>
              {degrees == null
                ? 'Direction undefined'
                : degrees.toFixed(1) + '° ' + headingLabel(degrees)}
            </h2>
            <p>{km(dist)} to the Kaaba</p>
          </div>
          <div className="prose">
            {relative && course != null && (
              <p>
                <b>{relative}</b> on a planned course of {Math.round(course) % 360}° true. This uses
                the estimated direction along your route. Your seat or vehicle may face another way.
              </p>
            )}
            <p>
              This bearing is measured clockwise from true north. Orient the top of the dial toward
              true north. The dial does not follow your phone’s rotation.
            </p>
            {sunTime && (
              <p>
                At {clock(sunTime.time, zone, twelve)}, the Sun’s direction is{' '}
                {sunTime.offset === 0
                  ? 'aligned with the Qibla'
                  : sunTime.offset === 180
                    ? 'opposite the Qibla'
                    : sunTime.offset > 0
                      ? '90° clockwise from the Qibla'
                      : '90° counterclockwise from the Qibla'}
                . Use a vertical object’s shadow to check alignment.
              </p>
            )}
            {degrees == null && (
              <p>The bearing is ambiguous at the Kaaba, its antipode and the geographic poles.</p>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}

export function DayList({
  times,
  rules,
  zone,
  date,
  twelve,
  highlight,
  onSelect,
  full = false,
}: {
  times: Times
  rules: Rules
  zone: string
  date: string
  twelve: boolean
  highlight?: EventKey
  onSelect?: (k: EventKey) => void
  full?: boolean
}) {
  const columns = full ? moreKeys : mainKeys
  return (
    <div className={'day-list' + (full ? ' extras' : '')}>
      {!full && mainKeys.some((k) => times[k].conflict) && (
        <Notice>
          These settings put two prayer boundaries in the same minute or out of order. Check the
          high-latitude rule, angles and offsets.
        </Notice>
      )}
      {!full && mainKeys.some((k) => times[k].skippedOffset) && (
        <Notice>
          An offset was skipped to keep times in order. Check{' '}
          {mainKeys
            .filter((k) => times[k].skippedOffset)
            .map((k) => names[k])
            .join(' and ')}
          .
        </Notice>
      )}
      {columns.map((k) => {
        const value = displayTime(times, k, rules)
        const delta = value == null ? 0 : dayDifference(date, localDate(value, zone))
        const forecast = isEstimate(times[k].basis)
        const active = highlight === k
        const Tag = onSelect ? 'button' : 'div'
        return (
          <Tag
            key={k}
            className={'time-row' + (active ? ' next' : '')}
            onClick={onSelect ? () => onSelect(k) : undefined}
          >
            {!full && <PrayerIcon event={k} />}
            <span className="event-name">{names[k]}</span>
            {active && <small className="next-tag">Next</small>}
            {forecast && <small className="estimated">Est.</small>}
            <span className="time-spacer" />
            <strong>
              {clock(value, zone, twelve)}
              {delta !== 0 && (
                <sup>
                  {delta > 0 ? '+' : ''}
                  {delta}d
                </sup>
              )}
            </strong>
            {onSelect && <ChevronRight className="row-chevron" size={15} />}
          </Tag>
        )
      })}
    </div>
  )
}

function criterion(key: EventKey, r: Rules) {
  const text: Partial<Record<EventKey, string>> = {
    imsak: r.extraFajr
      ? 'Earlier dawn at ' + r.imsakAngle + '° depression.'
      : r.imsakLead + ' minutes before Fajr.',
    fajr:
      'Morning prayer at ' +
      r.fajrAngle +
      '° depression.' +
      (r.extraFajr && r.maxFajrDelay
        ? ' The research profile can limit the delay after Imsak.'
        : ''),
    isfar: 'The sky brightens before sunrise. Safar uses 10° depression for this marker.',
    sunrise: 'The Sun’s upper edge appears above the apparent horizon. This marks the end of Fajr.',
    ishraq: 'The morning Sun reaches 5° apparent altitude.',
    istiwa: 'The beginning of the selected meridian passage interval.',
    transit: 'The Sun crosses the local meridian.',
    dahwa: 'The midpoint from dawn to sunset.',
    dhuhr: 'Midday prayer follows the selected meridian-passage rule.',
    asr:
      'The shadow grows by ' +
      (r.shadow === 1 ? 'one object length' : 'two object lengths') +
      ' beyond the noon shadow.',
    asr1: 'The shadow grows by one object length beyond the noon shadow.',
    asr2: 'The shadow grows by two object lengths beyond the noon shadow.',
    isfirar: 'The setting Sun reaches 5° apparent altitude.',
    sunset: 'The last edge of the disk disappears below the apparent horizon.',
    maghrib: r.maghribAngle
      ? 'Evening prayer uses ' + r.maghribAngle + '° depression.'
      : 'Evening prayer begins as the last edge of the disk disappears below the apparent horizon.',
    stars: 'The Sun reaches 10° depression in the evening.',
    red: 'The disappearance of red twilight uses ' + r.redAngle + '° depression.',
    white: 'The disappearance of white twilight uses ' + r.whiteAngle + '° depression.',
    isha:
      r.twilight === 'interval'
        ? r.fixedIsha + (r.ramadan ? 30 : 0) + ' minutes after sunset.'
        : r.twilight === 'seasonal'
          ? 'Red twilight in the summer half of the year and white in winter.'
          : r.twilight === 'white'
            ? 'White twilight at ' + r.whiteAngle + '° depression.'
            : 'Red twilight at ' + r.redAngle + '° depression.',
    midnight: 'Lower meridian passage. This is separate from the midpoint of the legal night.',
  }
  return (
    text[key] ||
    'A fraction of the interval from sunset to ' +
      (r.nightEnd === 'sunrise'
        ? 'sunrise'
        : r.nightEnd === 'fajr'
          ? 'Fajr prayer time'
          : 'the next dawn') +
      '.'
  )
}

function detailsFor(key: EventKey, r: Rules, times: Times, p: Prefs['place']) {
  if (key === 'fajr') return times[r.fajrEnd]
  if (key === 'asr')
    return r.asrEnd === 'yellowing'
      ? times.isfirar
      : r.asrEnd === 'sunset'
        ? times.sunset
        : times.asr2
  if (key === 'isha')
    return r.ishaEnd === 'dawn' ? schedule(p, times.transit.time! + DAY, r).imsak : times[r.ishaEnd]
  return null
}

export function Today({
  prefs,
  onPlace,
  onSettings,
  onPlan,
  onTrip,
}: {
  prefs: Prefs
  onPlace: () => void
  onSettings: () => void
  onPlan: () => void
  onTrip?: () => void
}) {
  const now = useNow(),
    { place: site, rules, twelve } = prefs
  const zone = site.zone,
    today = localDate(now, zone)
  const [selected, setSelected] = useState<string>()
  const [details, setDetails] = useState<EventKey>()
  const [expand, setExpand] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const date = selected ?? today
  const when = useMemo(() => candidates(date, '12:00', zone)[0], [date, zone])
  const isToday = date === today
  const day = useMemo(
    () => schedule(site, when ?? Date.parse(date + 'T12:00Z'), rules),
    [site, when, date, rules],
  )
  const minute = Math.floor(now / MIN) * MIN
  const next = useMemo(() => getNext(site, rules, minute), [site, rules, minute])
  const label = fmt(zone, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(when ?? now)
  const upcoming = next && displayTime(day, next.key, rules) === next.time ? next.key : undefined
  const changeDate = (d: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) setSelected(d === today ? undefined : d)
  }
  const detailTime = details ? displayTime(day, details, rules) : null
  const reference = details ? detailsFor(details, rules, day, site) : null
  const angle = detailTime == null ? null : solarPosition(detailTime, site).altitude
  return (
    <main className="wrap dashboard">
      <section className="hero">
        <div className="hero-copy">
          <button
            className="location-btn"
            onClick={onPlace}
            title="Change location and observer height"
          >
            <MapPin size={17} />
            <span>
              {site.name}
              {site.region ? ', ' + country(site.region) : ''}
            </span>
            <ChevronDown size={16} />
          </button>
          <div className="hero-time">
            <div className="hero-label">
              <span className="gold-rule" />
              Next prayer{next?.estimate ? ' · Estimated' : ''}
            </div>
            {next ? (
              <h1>
                {names[next.key]}{' '}
                <span>
                  {clock(next.time, zone, twelve).split(' ')[0]}
                  {twelve && <small> {clock(next.time, zone, twelve).split(' ')[1]}</small>}
                </span>
              </h1>
            ) : (
              <h1 className="no-event">No upcoming time</h1>
            )}
            {next && (
              <p>
                <Clock3 size={17} />
                {next.time - now < MIN
                  ? 'In less than a minute'
                  : 'In ' + countdown(next.time - now)}
                {localDate(next.time, zone) !== today && ' · ' + dateLabel(next.time, zone)}
              </p>
            )}
          </div>
        </div>
        <div className="hero-meta">
          <button onClick={onPlace} title="Observer altitude above sea level">
            <Mountain size={16} />
            {markHeight(site.altitude, prefs.feet)}
          </button>
          <i />
          <span>{zoneLabel(now, zone)}</span>
        </div>
      </section>
      {onTrip && (
        <button className="resume" onClick={onTrip}>
          Your trip is underway · Follow prayer times <ArrowRight size={18} />
        </button>
      )}
      <div className="dash-layout">
        <section className="panel daily">
          <div className="day-header split">
            <div>
              <h2>{isToday ? 'Today’s prayers' : 'Prayer times'}</h2>
              <p>{when == null ? date : label}</p>
            </div>
            <div className="date-nav">
              <button onClick={() => changeDate(shiftDate(date, -1))} aria-label="Previous day">
                <ChevronLeft size={18} />
              </button>
              <label title="Choose date">
                <CalendarDays size={18} />
                <input
                  ref={picker}
                  type="date"
                  aria-label="Choose prayer date"
                  value={date}
                  onClick={() => {
                    try {
                      picker.current?.showPicker()
                    } catch {
                      /* native input remains available */
                    }
                  }}
                  onChange={(e) => changeDate(e.target.value)}
                />
              </label>
              <button onClick={() => changeDate(shiftDate(date, 1))} aria-label="Next day">
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <div className="hijri split">
            <span>{when != null && hijriLabel(when, zone, prefs.hijriShift)}</span>
            {!isToday && (
              <button className="text-btn" onClick={() => setSelected(undefined)}>
                Back to today
              </button>
            )}
          </div>
          {when == null ? (
            <Notice kind="bad">No local noon on this calendar date. Choose another day.</Notice>
          ) : (
            <>
              <DayList
                times={day}
                rules={rules}
                date={date}
                zone={zone}
                twelve={twelve}
                highlight={upcoming}
                onSelect={setDetails}
              />
              {mainKeys.some((k) => day[k].time == null) && (
                <p className="hint">
                  A dash means no time can be determined with your selected rules.
                </p>
              )}
              <button
                className="more-btn"
                aria-expanded={expand}
                onClick={() => setExpand(!expand)}
              >
                {expand ? 'Hide additional times' : 'Show all times'}
                <ChevronDown size={16} className={expand ? 'flip' : ''} />
              </button>
              {expand && (
                <DayList
                  times={day}
                  rules={rules}
                  date={date}
                  zone={zone}
                  twelve={twelve}
                  onSelect={setDetails}
                  full
                />
              )}
            </>
          )}
        </section>
        <aside className="today-aside">
          <section className="panel teaser">
            <div>
              <h2>Plan a journey</h2>
              <p>Prayer times along your route, even when you’re offline.</p>
              <button className="primary" onClick={onPlan}>
                Plan a trip <ArrowRight size={17} />
              </button>
            </div>
          </section>
          <CompassCard point={site} noon={day.transit.time!} zone={zone} twelve={twelve} />
          <button className="panel method-card" onClick={onSettings}>
            <div className="method-icon">
              <SlidersHorizontal size={19} />
            </div>
            <div>
              <span>Calculation settings</span>
              <p>
                {rules.method === 'acaroglu' ? 'Acaroğlu' : methods[rules.method].name} ·{' '}
                {schools[rules.school]} · {rules.shadow === 2 ? 'Two shadows' : 'One shadow'}
              </p>
            </div>
            <ChevronRight size={17} />
          </button>
        </aside>
      </div>
      {details && (
        <Modal
          title={names[details]}
          subtitle={label}
          onClose={() => setDetails(undefined)}
          footer={
            <button
              className="primary"
              onClick={() => {
                setDetails(undefined)
                onSettings()
              }}
            >
              <SlidersHorizontal size={16} />
              Calculation settings
            </button>
          }
        >
          <div className="detail-time">
            <PrayerIcon event={details} />
            <strong>{clock(detailTime, zone, twelve)}</strong>
            {detailTime != null && (
              <small>
                {dateLabel(detailTime, zone)} · {zoneLabel(detailTime, zone)}
              </small>
            )}
          </div>
          <div className="prose">
            <p>{criterion(details, rules)}</p>
            <p>
              <b>{basisLabel[day[details].basis]}</b>
              {day[details].time == null
                ? ' · The selected method leaves this time unavailable.'
                : ''}
            </p>
            {reference?.time != null && (
              <p>
                Selected reference end · <b>{clock(reference.time, zone, twelve)}</b> (
                {schools[rules.school]} settings)
              </p>
            )}
            {day[details].skippedOffset ? (
              <p>The offset would cross another boundary. Safar kept the unshifted time.</p>
            ) : rules.offsets[details as PrayerKey] ? (
              <p>Time adjustment · {rules.offsets[details as PrayerKey]} minutes</p>
            ) : null}
            <p>
              <MapPin size={15} /> {site.name} · {coordinateText(site)}
              <br />
              Observer {markHeight(site.altitude, prefs.feet)} · Horizon{' '}
              {markHeight(site.horizon, prefs.feet)}
              {angle != null && (
                <>
                  <br />
                  Solar centre at this minute · {angle.toFixed(2)}°
                </>
              )}
            </p>
          </div>
        </Modal>
      )}
    </main>
  )
}
