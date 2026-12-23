import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Map as MapIcon,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import type { Coordinate } from '../astro/math'
import { methods, schools, type Rules } from '../astro/rules'
import { duration } from '../geo/time'
import { loadTerrain } from '../geo/terrain'
import type { Draft, Prefs } from '../storage/local'
import { endOf, firstTime, lastTime, shortName, startOf, withLayovers } from '../travel/path'
import { type Leg, modeNames, type Place } from '../travel/types'
import { errorText, km, Modal, modeIcons, Notice } from './common'
import { Flight, type EntryMode } from './Flight'
import { Land, ImportTrack } from './Land'
import { LegLine, LegReview } from './Leg'
import RouteMap from './Map'

interface PlanProps {
  prefs: Prefs
  draft: Draft
  onChange: (d: Draft) => void
  onSolve: (d: Draft) => void
  onSettings: () => void
  onReset: () => void
  onResult?: () => void
}
type MapClick = (p: Coordinate) => void
const modes: EntryMode[] = ['flight', 'road', 'bus', 'rail', 'track']
export function RulesButton({ rules, onSettings }: { rules: Rules; onSettings: () => void }) {
  return (
    <button className="settings-link" onClick={onSettings}>
      <SlidersHorizontal size={16} />
      <span>
        {rules.method === 'acaroglu' ? 'Acaroğlu' : methods[rules.method].name} ·{' '}
        {schools[rules.school]}
      </span>
    </button>
  )
}

export default function Planner({
  prefs,
  draft,
  onChange,
  onSolve,
  onReset,
  onSettings,
  onResult,
}: PlanProps) {
  const [mode, setMode] = useState<EntryMode>(
    () => (draft.legs.at(-1)?.mode as EntryMode) || 'flight',
  )
  const [input, setInput] = useState(!draft.legs.length)
  const [review, setReview] = useState<Leg>()
  const [index, setIndex] = useState<number>()
  const [preview, setPreview] = useState<Leg>()
  const [sequence, setSequence] = useState<Leg[]>([])
  const [pins, setPins] = useState<Place[]>([])
  const [error, setError] = useState('')
  const [reset, confirmReset] = useState(false)
  const [canPin, setCanPin] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  const [step, advance] = useState(0)
  const mapClick = useRef<MapClick | undefined>(undefined)
  const mapSetter = useCallback((fn: MapClick | undefined) => {
    mapClick.current = fn
    setCanPin(!!fn)
  }, [])
  const form = useRef<HTMLDivElement>(null)
  const legs = draft.legs
  const editing = index != null
  const previous = legs.at(-1)
  const journey = useMemo(() => {
    try {
      return { full: withLayovers(legs) }
    } catch (e) {
      return { full: legs, error: errorText(e) }
    }
  }, [legs])
  const active = review || preview
  const displayed = useMemo(
    () =>
      active
        ? index == null
          ? [...legs, active]
          : legs.map((l, i) => (i === index ? active : l))
        : sequence.length
          ? [...legs, ...sequence]
          : legs,
    [active, legs, index, sequence],
  )
  const miles = displayed.reduce((n, l) => n + (l.km ?? 0), 0)
  const usable = !review && input && !preview
  const onPin = usable && canPin ? (p: Coordinate) => mapClick.current?.(p) : undefined
  useEffect(() => {
    void loadTerrain().catch(() =>
      setError('The elevation grid could not load. Reconnect and retry offline setup.'),
    )
  }, [])
  function showForm() {
    requestAnimationFrame(() => {
      if ((form.current?.getBoundingClientRect().top ?? 1) < 0)
        form.current?.scrollIntoView({ block: 'start' })
    })
  }
  function stage(leg: Leg, i?: number) {
    setError('')
    setIndex(i)
    setReview(leg)
    setMapOpen(false)
    showForm()
  }
  function resetForm(next: EntryMode = mode, open = true) {
    setSequence([])
    setError('')
    setIndex(undefined)
    setReview(undefined)
    setPreview(undefined)
    setPins([])
    setInput(open)
    setMode(next)
    advance((n) => n + 1)
  }
  function setLegs(next: Leg[]) {
    setError('')
    onChange({ ...draft, legs: next })
  }
  function move(i: number, j: number) {
    const reordered = [...legs]
    ;[reordered[i], reordered[j]] = [reordered[j], reordered[i]]
    setLegs(reordered)
    resetForm(mode, false)
  }
  function apply(leg: Leg, more: boolean) {
    const next = editing ? legs.map((l, i) => (i === index ? leg : l)) : [...legs, leg]
    try {
      if (!editing) withLayovers(next)
    } catch (e) {
      setError(errorText(e))
      return
    }
    onChange({ ...draft, legs: next })
    resetForm(mode, more)
    window.scrollTo({ top: 0 })
    if (!more && !editing) onSolve({ ...draft, legs: next })
  }
  const entry = {
    prefs,
    previous,
    onReview: (l: Leg) => stage(l),
    onMap: mapSetter,
    onPreview: setPreview,
    onPins: setPins,
  }
  return (
    <main className="wrap travel-page">
      <div className="page-title split">
        <div>
          <h1>Trip planner</h1>
          <p>Find prayer times along your route.</p>
        </div>
        <div className="btns">
          {!!legs.length && (
            <button className="secondary" onClick={() => confirmReset(true)}>
              <Plus size={16} />
              New trip
            </button>
          )}
          <RulesButton rules={draft.rules ?? prefs.rules} onSettings={onSettings} />
        </div>
      </div>
      <div className="plan-grid">
        <div className="plan-form">
          {!!legs.length && (
            <section className="panel plan-legs">
              <div className="split">
                <h2>Itinerary</h2>
                <small>
                  {legs.length} leg{legs.length === 1 ? '' : 's'}
                </small>
              </div>
              {legs.map((leg, i) => {
                const wait = i === 0 ? 0 : startOf(leg) - endOf(legs[i - 1])
                return (
                  <div key={i}>
                    {wait > 0 && (
                      <div className="pause">
                        <Clock3 size={13} />
                        {duration(wait)} in {shortName(legs[i - 1].to)}
                      </div>
                    )}
                    <div className="leg-edit">
                      <button title="Edit leg" onClick={() => stage(leg, i)}>
                        <LegLine leg={leg} prefs={prefs} />
                      </button>
                      <div>
                        {i > 0 && (
                          <button
                            className="tiny"
                            title="Move up"
                            aria-label={'Move leg ' + (i + 1) + ' up'}
                            onClick={() => move(i, i - 1)}
                          >
                            <ChevronUp size={15} />
                          </button>
                        )}
                        {i < legs.length - 1 && (
                          <button
                            className="tiny"
                            title="Move down"
                            aria-label={'Move leg ' + (i + 1) + ' down'}
                            onClick={() => move(i, i + 1)}
                          >
                            <ChevronDown size={15} />
                          </button>
                        )}
                        <button
                          className="tiny"
                          title="Edit times"
                          aria-label={'Edit leg ' + (i + 1)}
                          onClick={() => stage(leg, i)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="tiny"
                          title="Remove leg"
                          aria-label={'Remove leg ' + (i + 1)}
                          onClick={() => {
                            setLegs(legs.filter((_, k) => i !== k))
                            resetForm(mode, legs.length === 1)
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
              {journey.error && <Notice kind="bad">{journey.error}</Notice>}
              {!review && (
                <>
                  <button
                    disabled={!!journey.error}
                    className="primary"
                    onClick={() => onSolve(draft)}
                  >
                    See prayer times <ArrowRight size={17} />
                  </button>
                  {input ? (
                    <button className="text-btn" onClick={() => resetForm(mode, false)}>
                      <X size={15} />
                      Cancel new leg
                    </button>
                  ) : (
                    <button
                      className="secondary"
                      onClick={() => {
                        resetForm()
                        showForm()
                      }}
                    >
                      <Plus size={16} />
                      Add another leg
                    </button>
                  )}
                </>
              )}
              {draft.rules && (
                <div className="stack-sm">
                  <small>Using the saved calculation settings.</small>
                  <button
                    className="text-btn"
                    onClick={() => onChange({ ...draft, rules: undefined })}
                  >
                    Use my current settings
                  </button>
                </div>
              )}
            </section>
          )}
          <div ref={form} className="plan-anchor">
            {(input || review) && (
              <div className="panel plan-controls">
                {input && (
                  <div hidden={!!review}>
                    {!!legs.length && <h3 className="leg-heading">Add leg {legs.length + 1}</h3>}
                    <div className="mode-tabs" role="group" aria-label="Travel mode">
                      {modes.map((k) => {
                        const Icon = modeIcons[k]
                        return (
                          <button
                            key={k}
                            aria-pressed={mode === k}
                            onClick={() => {
                              if (k !== mode) resetForm(k)
                            }}
                          >
                            <Icon size={20} />
                            {modeNames[k]}
                          </button>
                        )
                      })}
                    </div>
                    <div key={step}>
                      {mode === 'flight' ? (
                        <Flight
                          {...entry}
                          previewSequence={setSequence}
                          onSequence={(next) => {
                            try {
                              withLayovers([...legs, ...next])
                              setLegs([...legs, ...next])
                              resetForm('flight', false)
                              window.scrollTo({ top: 0 })
                            } catch (e) {
                              setError(errorText(e))
                            }
                          }}
                        />
                      ) : mode === 'track' ? (
                        <ImportTrack {...entry} />
                      ) : (
                        <Land {...entry} mode={mode} />
                      )}
                    </div>
                  </div>
                )}
                {review && (
                  <LegReview
                    key={index ?? 'new'}
                    leg={review}
                    prefs={prefs}
                    editing={editing}
                    error={error}
                    onBack={() => {
                      setReview(undefined)
                      setIndex(undefined)
                      setError('')
                    }}
                    onUse={apply}
                  />
                )}
                {error && !review && <Notice kind="bad">{error}</Notice>}
              </div>
            )}
          </div>
          {onResult && (
            <button className="text-btn" onClick={onResult}>
              Return to last results <ArrowRight size={16} />
            </button>
          )}
        </div>
        <section className={'panel map-panel' + (mapOpen ? ' expanded' : '')}>
          <div className="map-top split">
            <div className="inline">
              <MapIcon size={17} />
              <strong>Route overview</strong>
            </div>
            <button
              className="text-btn mobile-only"
              aria-expanded={mapOpen}
              onClick={() => setMapOpen(!mapOpen)}
            >
              {mapOpen ? 'Collapse' : 'Expand'} map
              {mapOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {!!displayed.length && (
              <div className="inline map-metrics">
                <span>{km(miles)}</span>
                {lastTime(displayed) > firstTime(displayed) && (
                  <span>{duration(lastTime(displayed) - firstTime(displayed))}</span>
                )}
              </div>
            )}
          </div>
          <RouteMap
            legs={displayed}
            pins={usable ? pins : undefined}
            onPin={onPin}
            center={displayed.length || pins.length ? undefined : prefs.place}
            initialZoom={displayed.length || pins.length ? 5 : 3.25}
          />
          <div className="map-foot">
            {onPin ? (
              <p>
                Choose places in the form or tap the map to set{' '}
                {mode === 'flight' ? 'airports' : 'stops'}. Use Streets for detail.
              </p>
            ) : displayed.length ? (
              <p>Solid lines follow the selected path. Dotted lines show interpolated gaps.</p>
            ) : (
              <p>
                {mode === 'flight'
                  ? 'Find a flight by number or choose Airports to set your own route.'
                  : 'Choose an itinerary to see the route here.'}
              </p>
            )}
            {displayed.length > 0 && (
              <span className="chip">
                <Check size={13} />
                {displayed.length} leg{displayed.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </section>
      </div>
      {reset && (
        <Modal
          title="Start a new trip?"
          onClose={() => confirmReset(false)}
          footer={
            <>
              <button className="text-btn" onClick={() => confirmReset(false)}>
                Keep editing
              </button>
              <button
                className="primary"
                onClick={() => {
                  onReset()
                  confirmReset(false)
                }}
              >
                Start new trip
              </button>
            </>
          }
        >
          <p>This clears your planner draft. Trips you saved offline will stay on this device.</p>
        </Modal>
      )}
    </main>
  )
}
