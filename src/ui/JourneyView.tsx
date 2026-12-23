import type { Journey, Leg } from '../travel/types'
import { android, installed } from '../mobile/platform'
import { AdjustTimes } from './AdjustTimes'
import { ComparePaths } from './ComparePaths'
import { PrintJourney } from './PrintJourney'
import type { Prefs } from '../storage/local'

import { useState, useMemo, useRef, useEffect } from 'react'
import {
  ArrowLeft,
  Bell,
  BellRing,
  Bookmark,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  Download,
  FileJson,
  FileSpreadsheet,
  Globe2,
  List,
  Map as MapIcon,
  Pencil,
  Plus,
  Printer,
  Waypoints,
  Route,
  CalendarDays,
  Save,
  SlidersHorizontal,
} from 'lucide-react'
import { clamp } from '../astro/math'
import { highRules, methods, schools } from '../astro/rules'
import { clock, dateLabel, duration, zoneLabel, stepOffset } from '../geo/time'
import { firstTime, lastTime, startOf, endOf, where } from '../travel/path'
import { primaryEvent, type ClockMode } from '../travel/presentation'
import { LegInfo, LegLine, sourceLabels } from './Leg'
import RouteMap from './Map'
import { Elevation, Position, Timeline } from './Timeline'
import { errorText, km, Modal, Notice, Switch, Tabs, useNow, Wait } from './common'
import type { DownloadKind } from '../storage/exports'

interface ViewProps {
  journey: Journey
  prefs: Prefs
  ready: boolean
  saved: boolean
  alertAt?: number
  openReminders?: (id: string) => void
  remindersOn: boolean
  exists: boolean
  onBack: () => void
  onEdit: () => void
  onSettings: () => void
  onCalculate: () => void
  onReschedule: (legs: Leg[]) => void
  onSave: (j: Journey, copy: boolean) => void
  saving: boolean
  toast: (text: string) => void
  onNew: () => void
}

const fileTypes = {
  html: {
    title: 'Offline travel file',
    icon: Globe2,
    text: 'A self-contained web page with the route, timeline, altitude and local calculations. Open in a browser.',
  },
  json: {
    title: 'Safar backup',
    icon: FileJson,
    text: 'Restore and recalculate this trip on another device using Saved trips.',
  },
  csv: {
    title: 'Prayer timeline',
    icon: FileSpreadsheet,
    text: 'CSV with every crossing, coordinates, altitude, UTC and local time.',
  },
  points: {
    title: 'Prayer times by position',
    icon: MapIcon,
    text: 'CSV of daily times at intervals along the route, plus stops and prayer crossings.',
  },
  track: {
    title: 'Timed route',
    icon: Route,
    text: 'CSV of track positions, heights, timestamps and interpolation flags.',
  },
  ics: {
    title: 'Calendar',
    icon: CalendarDays,
    text: 'Prayer starts and sunrise as calendar events. Reverse crossings and rule changes are excluded.',
  },
  gpx: {
    title: 'Map with prayer markers',
    icon: MapIcon,
    text: 'GPX track for compatible map apps. Includes heights, timed stops and prayer crossings.',
  },
} as const
function Downloads({
  journey,
  prefs,
  directions,
  onDirections,
  close,
}: {
  journey: Journey
  prefs: Prefs
  directions: boolean
  onDirections: (enabled: boolean) => void
  close: () => void
}) {
  const [busy, setBusy] = useState<DownloadKind>()
  const [sampling, select] = useState(false)
  const [minutes, setMinutes] = useState(15)
  const [share, setShare] = useState(false)
  const controller = useRef(new AbortController())
  useEffect(() => () => controller.current.abort(), [])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function get(kind: DownloadKind) {
    try {
      setBusy(kind)
      setError('')
      setMessage('')
      const { download } = await import('../storage/exports')
      const status = await download(journey, kind, prefs, minutes, controller.current.signal, share)
      setMessage(status ?? '')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(undefined)
    }
  }
  return (
    <Modal
      title={installed ? 'Export trip' : 'Download trip'}
      subtitle={journey.name}
      onClose={close}
    >
      {android && (
        <Switch
          title="Share with another app"
          hint={
            share ? 'Choose an app after selecting a format.' : 'Save to a folder on this device.'
          }
          checked={share}
          onChange={setShare}
        />
      )}
      {installed && !android && (
        <p className="hint">
          Choose a format, then select Save to Files or an app in the share sheet.
        </p>
      )}
      {sampling ? (
        <div className="form-stack">
          <label className="form-field">
            <span>Minutes between positions</span>
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[1, 5, 10, 15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            Each row gives the entire local day’s prayer schedule if you stayed at that point and
            height. The prayer timeline gives the actual crossings along the moving route.
          </p>
          <button className="primary" disabled={!!busy} onClick={() => void get('points')}>
            {busy ? (
              <Wait>Calculating positions</Wait>
            ) : (
              <>
                <Download size={15} />
                {installed ? 'Export' : 'Download'} position CSV
              </>
            )}
          </button>
          <button
            className="text-btn"
            disabled={!!busy}
            onClick={() => {
              select(false)
              setMessage('')
              setError('')
            }}
          >
            <ArrowLeft size={15} />
            All formats
          </button>
        </div>
      ) : (
        <div className="export-list">
          {(Object.keys(fileTypes) as DownloadKind[]).map((k) => {
            const { title, icon: Icon, text } = fileTypes[k]
            return (
              <button
                key={k}
                disabled={!!busy}
                onClick={() => (k === 'points' ? select(true) : void get(k))}
              >
                <div className="method-icon">
                  <Icon size={18} />
                </div>
                <div>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </div>
                {busy === k ? <Wait /> : <Download size={16} />}
              </button>
            )
          })}
        </div>
      )}
      {message && <Notice kind="good">{message}</Notice>}
      {error && <Notice kind="bad">{error}</Notice>}
      {journey.legs.some((l) => l.directions?.length) && (
        <Switch
          title="Print driving directions"
          hint="Add the planned road steps after the prayer times."
          checked={directions}
          onChange={onDirections}
        />
      )}
      <button
        className="secondary"
        onClick={() => {
          if (installed) {
            void import('../mobile/documents')
              .then((m) => m.printTrip(journey.name))
              .catch((e) => setError(errorText(e)))
          } else {
            close()
            setTimeout(() => window.print(), 100)
          }
        }}
      >
        <Printer size={16} />
        Print or save PDF
      </button>
      <p className="hint">These files contain your itinerary and locations. Keep them private.</p>
    </Modal>
  )
}

function Details({
  journey,
  prefs,
  onSettings,
  seek,
}: {
  journey: Journey
  prefs: Prefs
  onSettings: () => void
  seek: (t: number) => void
}) {
  const { legs, rules } = journey
  return (
    <section className="panel details-card">
      <h2>Trip details</h2>
      {legs.map((l, i) => (
        <details key={i} className="settings-group">
          <summary>
            <LegLine leg={l} prefs={prefs} />
            <ChevronDown className="arrow" size={16} />
          </summary>
          <div className="stack-sm">
            <b>{sourceLabels[l.source]}</b>
            <div className="split">
              {[startOf(l), endOf(l)].map((t, j) => {
                const site = j ? l.to : l.from
                return (
                  <button key={j} className="point-link" onClick={() => seek(t)}>
                    {site.name}
                    <small>
                      {dateLabel(t, site.zone)} · {clock(t, site.zone, prefs.twelve)} ·{' '}
                      {zoneLabel(t, site.zone)}
                    </small>
                  </button>
                )
              })}
            </div>
            <LegInfo leg={l} prefs={prefs} />
            {l.directions && (
              <details className="steps">
                <summary>
                  <Route size={16} /> Driving directions · {l.directions.length} steps{' '}
                  <ChevronDown size={16} className="arrow" />
                </summary>
                <small>
                  OSRM · ©{' '}
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                  >
                    OpenStreetMap contributors
                  </a>
                  . Estimated directions. Check road signs.
                </small>
                <div>
                  {l.directions.map((step, k) => (
                    <button onClick={() => seek(step.t)} key={k}>
                      <b>{k + 1}</b>
                      <span>
                        {step.instruction}
                        <small>
                          {km(step.km)} · {stepOffset(step.t - startOf(l))}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>
        </details>
      ))}
      <details className="settings-group">
        <summary>
          <SlidersHorizontal size={17} />
          Calculation settings
          <ChevronDown className="arrow" size={16} />
        </summary>
        <div className="stack-sm">
          <p>
            {methods[rules.method].name} · {schools[rules.school]} ·{' '}
            {rules.shadow === 2 ? 'Two shadows' : 'One shadow'}
          </p>
          <p>
            Fajr {rules.fajrAngle}° · Isha{' '}
            {rules.twilight === 'interval'
              ? rules.fixedIsha + (rules.ramadan ? 30 : 0) + ' min after sunset'
              : rules.twilight === 'seasonal'
                ? 'seasonal twilight'
                : (rules.twilight === 'white' ? rules.whiteAngle : rules.redAngle) + '°'}
          </p>
          <p>
            High latitudes · {highRules[rules.high]}.{' '}
            {rules.dip ? 'Includes observer height.' : 'Height adjustment off.'}
          </p>
          <button className="text-btn" onClick={onSettings}>
            Change settings
          </button>
        </div>
      </details>
    </section>
  )
}

export default function JourneyView(props: ViewProps) {
  const {
    journey,
    prefs,
    ready,
    exists,
    saved,
    onEdit,
    onBack,
    onSettings,
    onSave,
    onCalculate,
    onNew,
    saving,
  } = props
  const { legs, events } = journey
  const now = useNow(15000)
  const start = firstTime(legs),
    end = lastTime(legs)
  const [live, follow] = useState(now >= start && now <= end)
  const [position, setPosition] = useState(start)
  const [showSave, setShowSave] = useState(false)
  const [showDownload, setShowDownload] = useState(false)
  const [directions, printDirections] = useState(false)
  const [adjust, setAdjust] = useState(false)
  const [comparison, compare] = useState(false)
  const [mode, setMode] = useState<ClockMode>('departure')
  const [full, all] = useState(false)
  const [name, setName] = useState(journey.name)
  const [panel, setPanel] = useState<'timeline' | 'position' | 'details'>('timeline')
  const at = live ? clamp(now, start, end) : position
  const point = useMemo(() => where(legs, at).point, [legs, at])
  const primary = useMemo(() => events.filter((e) => primaryEvent(e.key)), [events])
  const frame = useRef<HTMLDivElement>(null)
  const changed = JSON.stringify(journey.rules) !== JSON.stringify(prefs.rules)
  const seek = (t: number) => {
    follow(false)
    setPosition(clamp(t, start, end))
  }
  const jump = (t: number) => {
    seek(t)
    const box = frame.current?.getBoundingClientRect()
    if (box && box.bottom < window.innerHeight * 0.25)
      frame.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const save = (copy: boolean) => {
    if (!name.trim()) return
    setShowSave(false)
    onSave({ ...journey, name: name.trim() }, copy)
  }
  useEffect(() => {
    const crossing = journey.events.find((e) => e.t === props.alertAt)
    if (crossing) {
      seek(crossing.t)
      setPanel('timeline')
    }
  }, [props.alertAt, journey])
  const context = { at, mode, journey, prefs, seek }
  const uniqueLegs = legs.filter((l) => l.mode !== 'layover')
  const alternatives = legs.filter((l) => l.alternatives?.length)
  const forecast = legs.some((l) => l.source === 'forecast' || l.source === 'airports')
  return (
    <main className="wrap travel-page result-page">
      <PrintJourney
        journey={journey}
        prefs={prefs}
        full={full}
        mode={mode}
        directions={directions}
      />
      <div className="split back-row">
        <button className="text-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          {saved ? 'Saved trips' : 'Trip planner'}
        </button>
        <button className="text-btn" onClick={onNew}>
          <Plus size={16} />
          New trip
        </button>
      </div>
      <div className="page-title split">
        <div>
          <h1>{journey.name}</h1>
          <div className="metrics">
            <span>{dateLabel(start, legs[0].from.zone, true)}</span>
            <span>
              {uniqueLegs.length} leg{uniqueLegs.length === 1 ? '' : 's'}
            </span>
            <span>{duration(end - start)}</span>
            <span>{km(legs.reduce((s, l) => s + (l.km ?? 0), 0))}</span>
            {forecast && <span className="chip">Flight estimate</span>}
            <button type="button" className="adjust-btn" onClick={() => setAdjust(true)}>
              <Clock3 size={14} /> Adjust times
            </button>
            {alternatives.length > 0 && (
              <button type="button" className="adjust-btn" onClick={() => compare(true)}>
                <Waypoints size={15} /> Compare paths
              </button>
            )}
            {saved && props.openReminders && (
              <button
                type="button"
                className="adjust-btn"
                onClick={() => props.openReminders?.(journey.id)}
              >
                {props.remindersOn ? <BellRing size={15} /> : <Bell size={15} />}{' '}
                {props.remindersOn ? 'Reminders on' : 'Reminders'}
              </button>
            )}
          </div>
        </div>
        <div className="btns">
          <button className="secondary" onClick={onEdit}>
            <Pencil size={15} />
            Edit
          </button>
          <button className="secondary" onClick={() => setShowDownload(true)}>
            <Download size={16} />
            {installed ? 'Export' : 'Download'}
          </button>
          <button
            className={saved ? 'saved-button secondary' : 'primary'}
            onClick={() => setShowSave(true)}
            disabled={saving}
          >
            {saving ? (
              <Wait>Saving</Wait>
            ) : saved ? (
              <>
                <CircleCheck size={16} />
                Saved
              </>
            ) : exists ? (
              <>
                <Save size={16} />
                Update trip
              </>
            ) : (
              <>
                <Bookmark size={16} />
                Save offline
              </>
            )}
          </button>
        </div>
      </div>
      {comparison && (
        <ComparePaths
          route={alternatives}
          rules={journey.rules}
          at={at}
          twelve={prefs.twelve}
          onClose={() => compare(false)}
        />
      )}
      {adjust && (
        <AdjustTimes
          route={uniqueLegs}
          at={at}
          onChange={(v) => {
            setAdjust(false)
            props.onReschedule(v)
          }}
          onClose={() => setAdjust(false)}
        />
      )}
      {changed && (
        <div className="updated-rules">
          <span>This trip uses different calculation settings.</span>
          <button className="text-btn" onClick={onCalculate}>
            Recalculate with my settings
          </button>
        </div>
      )}
      <div className={'results-grid show-' + panel}>
        <section className="panel trip-map" ref={frame}>
          <RouteMap
            legs={legs}
            events={full ? events : primary}
            current={point}
            onSeek={seek}
            twelve={prefs.twelve}
          />
          <Elevation
            {...context}
            point={point}
            live={live}
            now={now}
            follow={(v) => {
              if (!v) setPosition(at)
              follow(v)
            }}
          />
        </section>
        <div className="result-tabs">
          <Tabs
            active={panel}
            onChange={setPanel}
            aria="Journey sections"
            items={{
              timeline: (
                <>
                  <List size={15} />
                  Timeline
                </>
              ),
              position: (
                <>
                  <MapIcon size={15} />
                  At point
                </>
              ),
              details: 'Trip details',
            }}
          />
        </div>
        <div className="timeline-box">
          <Timeline
            {...context}
            seek={jump}
            onMode={setMode}
            full={full}
            toggle={() => all(!full)}
          />
        </div>
        <div className="position-box">
          <Position journey={journey} prefs={prefs} at={at} point={point} seek={seek} />
        </div>
        <div className="details-box">
          <Details journey={journey} prefs={prefs} onSettings={onSettings} seek={jump} />
        </div>
      </div>
      <div className="journey-disclaimer">
        <span>
          Travel times, heights and prayer boundaries are estimates. Check your route and local
          guidance.
        </span>
        <button className="text-btn" onClick={onSettings}>
          <SlidersHorizontal size={15} />
          Settings
        </button>
      </div>
      {showSave && (
        <Modal
          title={exists ? 'Save changes' : 'Save offline'}
          onClose={() => setShowSave(false)}
          footer={
            <>
              <button className="text-btn" onClick={() => setShowSave(false)}>
                Cancel
              </button>
              <button className="primary" disabled={!name.trim()} onClick={() => save(false)}>
                <Check size={16} />
                {exists ? 'Update saved trip' : 'Save trip'}
              </button>
            </>
          }
        >
          <label className="form-field">
            <span>Trip name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save(false)
              }}
              maxLength={150}
            />
          </label>
          <p>
            The map overview, timed route, prayer timeline and calculation settings will be saved on
            this device.
          </p>
          {!ready && (
            <Notice>
              Offline setup is incomplete. Check Offline access before leaving, or download a travel
              file.
            </Notice>
          )}
          {exists && (
            <button className="secondary" disabled={!name.trim()} onClick={() => save(true)}>
              Save as a separate trip
            </button>
          )}
        </Modal>
      )}
      {showDownload && (
        <Downloads
          journey={journey}
          prefs={prefs}
          directions={directions}
          onDirections={printDirections}
          close={() => setShowDownload(false)}
        />
      )}
    </main>
  )
}
