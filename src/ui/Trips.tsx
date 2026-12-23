import type { Dispatch, SetStateAction } from 'react'
import type { Page } from '../main'
import Solver from '../travel/solver.worker.ts?worker&inline'
import { installed } from '../mobile/platform'
import type { Prefs } from '../storage/local'
import type { Journey } from '../travel/types'

import { useState, useRef, useEffect } from 'react'
import { ArrowRight, Bookmark, ChevronRight, HardDrive, Import, Plus, Trash2 } from 'lucide-react'
import {
  parseJourney,
  readDraft,
  storeDraft,
  saveTrip,
  removeTrip,
  makeID,
  type Draft,
} from '../storage/local'
import { dateLabel, duration } from '../geo/time'
import { firstTime, lastTime, withLayovers } from '../travel/path'
import { names, mainKeys } from '../astro/rules'
import { routeTitle } from './Leg'
import Planner from './Planner'
import JourneyView from './JourneyView'
import { errorText, km, Modal, modeIcons, Notice, Wait } from './common'

interface TripsProps {
  page: Page
  url: string
  prefs: Prefs
  trips: Journey[]
  setTrips: Dispatch<SetStateAction<Journey[]>>
  onSettings: () => void
  reminderIds: string[]
  openReminders?: (id: string) => void
  toast: (message: string) => void
  go: (dest: Page | `saved/${string}`) => void
  ready: boolean
}

function asDraft(item: Journey): Draft {
  return {
    legs: item.legs.filter((l) => l.mode !== 'layover'),
    name: item.name,
    rules: item.rules,
    id: item.id,
  }
}
const fresh = (): Draft => ({ legs: [], name: '' })

interface SavedProps {
  items: Journey[]
  open: (j: Journey) => void
  remove: (j: Journey) => void
  start: () => void
  restore: (f: File) => void
  ready: boolean
}

function Saved({ items, open, remove, start, restore, ready }: SavedProps) {
  const [del, ask] = useState<Journey>()
  const file = useRef<HTMLInputElement>(null)
  return (
    <main className="wrap travel-page">
      <div className="page-title split">
        <div>
          <h1>Saved trips</h1>
          <p>
            {items.length
              ? items.length +
                ' ' +
                (items.length === 1 ? 'journey' : 'journeys') +
                ' on this device.'
              : 'Keep your routes and prayer times together.'}
          </p>
        </div>
        <div className="btns">
          <input
            aria-label="Restore journey"
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) restore(f)
              e.target.value = ''
            }}
          />
          <button className="secondary" onClick={() => file.current?.click()}>
            <Import size={16} />
            Import backup
          </button>
          <button className="primary" onClick={start}>
            <Plus size={17} />
            Plan a trip
          </button>
        </div>
      </div>
      {items.length ? (
        <div className="saved-grid">
          {items.map((j) => {
            const start = firstTime(j.legs),
              end = lastTime(j.legs)
            const main = j.events.filter((v) => mainKeys.some((k) => k === v.key))
            const modes = [...new Set(j.legs.map((l) => l.mode).filter((m) => m !== 'layover'))]
            const current = start <= Date.now() && end >= Date.now()
            return (
              <article className="panel saved-card" key={j.id}>
                <div className="split">
                  <div className="inline">
                    {modes.map((m) => {
                      const Icon = modeIcons[m]
                      return (
                        <div className="method-icon" key={m}>
                          <Icon size={18} />
                        </div>
                      )
                    })}
                    {current && <span className="chip">Underway</span>}
                  </div>
                  <button
                    className="icon-btn"
                    title="Delete saved trip"
                    aria-label={'Delete ' + j.name}
                    onClick={() => ask(j)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <button className="saved-main" onClick={() => open(j)}>
                  <h2>{j.name}</h2>
                  <p>
                    {dateLabel(start, j.legs[0].from.zone, true)} · {duration(end - start)} ·{' '}
                    {km(j.legs.reduce((s, l) => s + (l.km ?? 0), 0))}
                  </p>
                  <span className="saved-events">
                    {main.length
                      ? main.slice(0, 5).map((e, i) => <b key={i}>{names[e.key]}</b>)
                      : 'No prayer crossings'}
                    {main.length > 5 ? ' +' + (main.length - 5) : ''}
                  </span>
                  <div className="split">
                    <span className="inline">
                      <HardDrive size={15} />
                      {ready ? 'Available offline' : 'Saved on device'}
                    </span>
                    <ChevronRight size={17} />
                  </div>
                </button>
              </article>
            )
          })}
        </div>
      ) : (
        <section className="panel empty-saved">
          <div className="empty-art" />
          <div className="form-stack">
            <Bookmark size={26} />
            <h2>Your travel library</h2>
            <p>
              Plan a trip and select Save offline. You can reopen the map, move along the route and
              check every prayer time here.
            </p>
            <button className="primary" onClick={start}>
              Open trip planner <ArrowRight size={17} />
            </button>
          </div>
        </section>
      )}
      <div className="saved-hint">
        <HardDrive size={16} />
        {installed
          ? 'Trips stay on this device. Export a JSON backup before changing devices or uninstalling Safar.'
          : 'Saved trips stay in this browser. Download a travel file or JSON backup before clearing site data.'}
      </div>
      {del && (
        <Modal
          title="Delete this trip?"
          onClose={() => ask(undefined)}
          footer={
            <>
              <button className="text-btn" onClick={() => ask(undefined)}>
                Cancel
              </button>
              <button
                className="secondary danger"
                onClick={() => {
                  remove(del)
                  ask(undefined)
                }}
              >
                Delete trip
              </button>
            </>
          }
        >
          <p>
            Remove “{del.name}” and its saved prayer times from this device. Downloaded files are
            unaffected.
          </p>
        </Modal>
      )}
    </main>
  )
}

export default function Trips(props: TripsProps) {
  const { page, url, prefs, trips, setTrips, onSettings, go, toast, ready } = props
  const [draft, setDraft] = useState<Draft>()
  const [preview, setPreview] = useState<Journey>()
  const [revision, setRevision] = useState(0)
  const [solving, setSolving] = useState(false)
  const [issue, setIssue] = useState('')
  const [saving, setSaving] = useState(false)
  const solver = useRef<Worker | null>(null)
  const problem = useRef(false)
  const itemKey = url.split('/')[1]
  const saved = page === 'saved' ? trips.find((j) => j.id === itemKey) : undefined
  const detail = saved ?? (page === 'plan' && itemKey === 'times' ? preview : undefined)
  useEffect(() => {
    let live = true
    readDraft()
      .then((v) => {
        if (live) setDraft(v ?? fresh())
      })
      .catch(() => {
        if (live) setDraft(fresh())
      })
    return () => {
      live = false
      solver.current?.terminate()
    }
  }, [])
  useEffect(() => {
    if (!draft) return
    void storeDraft(draft).catch(() => {
      if (!problem.current)
        toast('Draft storage unavailable. Download your itinerary before leaving.')
      problem.current = true
    })
  }, [draft])
  function cancel() {
    solver.current?.terminate()
    solver.current = null
    setSolving(false)
  }
  function display(j: Journey) {
    setPreview(j)
    window.location.hash = 'plan/times'
    window.scrollTo({ top: 0 })
  }
  function solve(d: Draft) {
    cancel()
    setIssue('')
    try {
      const legs = withLayovers(d.legs)
      if (!legs.length) throw new Error('Add a route to get started.')
      const rules = d.rules ?? prefs.rules
      const worker = (solver.current = new Solver())
      setSolving(true)
      worker.onmessage = ({ data }) => {
        if (solver.current !== worker) return
        cancel()
        if (data.error) {
          setIssue(data.error)
          return
        }
        const j: Journey = {
          version: 1,
          id: d.id || makeID(),
          name: d.name.trim() || routeTitle(legs),
          savedAt: 0,
          rules,
          legs,
          events: data.events,
        }
        setDraft({ ...asDraft(j), rules: d.rules })
        display(j)
      }
      worker.onerror = (e) => {
        if (solver.current !== worker) return
        cancel()
        setIssue(e.message || 'Unable to open the calculator. Reload Safar and try again.')
      }
      worker.postMessage({ legs, rules })
    } catch (e) {
      cancel()
      setIssue(errorText(e))
    }
  }
  function edit(j: Journey) {
    setDraft(asDraft(j))
    setRevision((n) => n + 1)
    setPreview(j)
    go('plan')
  }
  async function save(j: Journey, copy = false) {
    try {
      setSaving(true)
      const current = { ...j, savedAt: Date.now(), id: copy ? makeID() : j.id }
      await saveTrip(current)
      setTrips((old) => [current, ...old.filter((i) => i.id !== current.id)])
      if (draft?.id === j.id) setDraft(asDraft(current))
      if (preview?.id === j.id) setPreview(current)
      go(`saved/${current.id}`)
      if (installed) void import('../mobile/device').then((m) => m.confirmSave()).catch(() => {})
      else void navigator.storage?.persist?.().catch(() => {})
      toast(
        ready ? 'Trip saved for offline use.' : 'Trip saved. Check Offline access before leaving.',
      )
    } catch {
      setIssue('Could not write to device storage. Download a travel file or free some space.')
    } finally {
      setSaving(false)
    }
  }
  async function remove(j: Journey) {
    try {
      await removeTrip(j.id)
      setTrips((old) => old.filter((i) => i.id !== j.id))
      if (preview?.id === j.id) setPreview(undefined)
      if (draft?.id === j.id) setDraft(fresh())
      toast('Saved trip deleted.')
    } catch {
      setIssue('Could not delete the trip. Check device storage.')
    }
  }
  async function restore(file: File) {
    try {
      const trip = parseJourney(await file.text())
      solve({ ...trip, legs: trip.legs.filter((l) => l.mode !== 'layover') })
    } catch (e) {
      setIssue(errorText(e))
    }
  }
  const reset = () => {
    setDraft(fresh())
    setPreview(undefined)
    setRevision((n) => n + 1)
  }
  if (!draft)
    return (
      <div className="loading">
        <Wait>Loading your trips</Wait>
      </div>
    )
  return (
    <>
      <div hidden={page !== 'plan' || !!detail}>
        {(page === 'plan' || draft.legs.length > 0) && (
          <Planner
            key={revision}
            prefs={prefs}
            draft={draft}
            onSettings={onSettings}
            onChange={setDraft}
            onReset={reset}
            onSolve={solve}
            onResult={preview ? () => display(preview) : undefined}
          />
        )}
      </div>
      {detail ? (
        <JourneyView
          key={
            detail.id +
            '-' +
            detail.savedAt +
            '-' +
            firstTime(detail.legs) +
            '-' +
            lastTime(detail.legs)
          }
          journey={detail}
          alertAt={saved ? Number(url.split('/')[2]) : undefined}
          openReminders={props.openReminders}
          remindersOn={props.reminderIds.includes(detail.id)}
          prefs={prefs}
          ready={ready}
          saved={!!saved}
          exists={trips.some((t) => t.id === detail.id)}
          onBack={() => go(saved ? 'saved' : 'plan')}
          onEdit={() => edit(detail)}
          onSettings={onSettings}
          onCalculate={() => solve({ ...asDraft(detail), rules: prefs.rules })}
          onReschedule={(legs) => {
            setRevision((v) => v + 1)
            solve({ ...asDraft(detail), legs })
          }}
          onSave={(j, copy) => void save(j, copy)}
          saving={saving}
          toast={toast}
          onNew={() => {
            reset()
            go('plan')
          }}
        />
      ) : (
        page === 'saved' && (
          <Saved
            items={trips}
            ready={ready}
            open={(j) => go(`saved/${j.id}`)}
            remove={(j) => void remove(j)}
            start={() => go('plan')}
            restore={(f) => void restore(f)}
          />
        )
      )}
      {solving && (
        <Modal
          title="Calculating your journey"
          onClose={cancel}
          footer={
            <button className="secondary" onClick={cancel}>
              Cancel
            </button>
          }
        >
          <Wait>Finding prayer times as your position and altitude change…</Wait>
        </Modal>
      )}
      {issue && (
        <Modal title="Trip planner" onClose={() => setIssue('')}>
          <Notice kind="bad">{issue}</Notice>
        </Modal>
      )}
    </>
  )
}
