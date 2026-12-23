import { useState, useRef, useEffect } from 'react'
import { ArrowRight, ChevronDown, Plus, Search, Trash2 } from 'lucide-react'
import { clock, dateLabel, duration, shiftDate, localDate } from '../geo/time'
import { getDirectory, type Directory } from '../geo/places'
import type { Service } from '../travel/services'
import { MIN } from '../astro/math'
import { chooseConnections, findFlights } from '../travel/findFlights'
import { startOf, endOf, pause, shortName } from '../travel/path'
import type { Leg } from '../travel/types'
import type { Prefs } from '../storage/local'
import { Modal, Notice, errorText, useOnline, Wait } from './common'
import { LegInfo, LegReview, routeTitle, sourceLabels } from './Leg'
import { FlightDetails } from './FlightDetails'

interface Row {
  number: string
  date: string
  custom?: Leg
}
interface Props {
  previous?: Leg
  prefs: Prefs
  initial: Row
  onUse: (legs: Leg[]) => void
  onPreview: (legs: Leg[]) => void
}
export function FlightSequence({ previous, prefs, initial, onUse, onPreview }: Props) {
  const [rows, setRows] = useState<Row[]>([initial, { number: '', date: initial.date }])
  const [choices, setChoices] = useState<Leg[][]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<number>()
  const [missingFlight, setMissing] = useState<{
    index: number
    routes: Service[]
    dir: Directory
    earlier: Leg[][]
  }>()
  const request = useRef<AbortController | null>(null)
  const online = useOnline()
  const selected = picked.map((n, i) => choices[i][n])
  const time = (leg: Leg, end = false) => {
    const stamp = end ? endOf(leg) : startOf(leg)
    const zone = end ? leg.to.zone : leg.from.zone
    return dateLabel(stamp, zone) + ' · ' + clock(stamp, zone, prefs.twelve)
  }
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  function change(next: Row[]) {
    request.current?.abort()
    setBusy('')
    setPicked([])
    setChoices([])
    setError('')
    onPreview([])
    setRows(next)
  }
  function update(i: number, key: keyof Row, value: string) {
    const changed = rows.map((entry, j) => {
      if (i === j) return { ...entry, [key]: value, custom: undefined }
      if (key === 'date' && value && j > i && entry.date === rows[i].date && !entry.number)
        return { ...entry, date: value }
      return entry
    })
    change(changed)
  }
  function customRow(i: number, leg: Leg) {
    return rows.map((r, j) =>
      i === j
        ? {
            ...r,
            date: localDate(startOf(leg), leg.from.zone),
            number: leg.label ?? r.number,
            custom: leg,
          }
        : r,
    )
  }
  async function search(entries: Row[] = rows, earlier: Leg[][] = []) {
    change(entries)
    const controller = (request.current = new AbortController())
    try {
      const results: Leg[][] = [...earlier]
      const missing = entries.findIndex(
        (v) => !v.number.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(v.date),
      )
      if (missing >= 0)
        throw new Error('Enter the number and departure date for flight ' + (missing + 1) + '.')
      for (const [i, row] of entries.entries()) {
        if (i < earlier.length) continue
        if (row.custom) {
          results.push([row.custom])
          continue
        }
        setBusy('Finding flight ' + (i + 1) + ' of ' + entries.length)
        const result = await findFlights(row, { online, signal: controller.signal })
        if (controller.signal.aborted) return
        if (!result.legs.length) {
          const dir = await getDirectory()
          if (!controller.signal.aborted)
            setMissing({ index: i, routes: result.routes, dir, earlier: results })
          return
        }
        results.push(result.legs)
      }
      const best = chooseConnections(results, previous)
      setPicked(best)
      setChoices(results)
      onPreview(best.map((n, i) => results[i][n]))
    } catch (e) {
      if (!controller.signal.aborted) setError(errorText(e))
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }
  const transfer = selected.map((leg, i) => {
    const prior = selected[i - 1] ?? previous
    if (!prior) return null
    try {
      pause(prior, leg)
      const length = startOf(leg) - endOf(prior)
      return { wait: duration(length) + ' in ' + shortName(leg.from), tight: length < 45 * MIN }
    } catch (e) {
      return { issue: errorText(e) }
    }
  })
  const ready = selected.length === rows.length
  return (
    <div className="form-stack">
      <p className="hint">
        Enter flights in travel order. Use the date at each departure airport, including any
        overnight connections.
      </p>
      {rows.map((row, i) => {
        const leg = selected[i]
        const connection = transfer[i]
        const title = 'Flight ' + (i + 1)
        return (
          <div key={i} className="stack-sm sequence-row">
            {connection?.wait && (
              <div className="pause">
                <span>
                  {connection.wait}
                  {connection.tight ? ' · Check transfer time' : ''}
                </span>
              </div>
            )}
            {connection?.issue && <Notice kind="bad">{connection.issue}</Notice>}
            <div className="sequence-fields">
              <label className="form-field">
                <span>{title}</span>
                <input
                  type="text"
                  placeholder={i ? 'e.g. EK2' : 'e.g. LH400'}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={14}
                  aria-label={title + ' number'}
                  value={row.number}
                  onChange={(e) => update(i, 'number', e.target.value.toUpperCase())}
                />
              </label>
              <label className="form-field">
                <span>Departure date</span>
                <input
                  type="date"
                  aria-label={title + ' departure date'}
                  value={row.date}
                  onChange={(e) => update(i, 'date', e.target.value)}
                />
              </label>
              <button
                type="button"
                className="tiny"
                disabled={rows.length <= 2}
                aria-label={'Remove flight ' + (i + 1)}
                onClick={() => change(rows.filter((_, k) => k !== i))}
              >
                <Trash2 size={16} />
              </button>
            </div>
            {row.custom && (
              <button
                className="text-btn"
                type="button"
                onClick={() =>
                  change(rows.map((r, k) => (k === i ? { ...r, custom: undefined } : r)))
                }
              >
                Using your times · Reset flight {i + 1}
              </button>
            )}
            {leg && (
              <div className="subpanel stack-sm">
                {choices[i].length > 1 ? (
                  <label className="form-field">
                    <span>Choose a sector</span>
                    <select
                      aria-label={title + ' route'}
                      value={picked[i]}
                      onChange={(e) => {
                        const next = picked.map((v, k) => (k === i ? Number(e.target.value) : v))
                        setPicked(next)
                        onPreview(next.map((v, k) => choices[k][v]))
                      }}
                    >
                      {choices[i].map((item, n) => (
                        <option key={n} value={n}>
                          {routeTitle([item])} ·{' '}
                          {clock(startOf(item), item.from.zone, prefs.twelve)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <strong>{routeTitle([leg])}</strong>
                )}
                <div className="split">
                  <span>{shortName(leg.from)}</span>
                  <strong>{time(leg)}</strong>
                </div>
                <div className="split">
                  <span>{shortName(leg.to)}</span>
                  <strong>{time(leg, true)}</strong>
                </div>
                <details className="evidence">
                  <summary>
                    {sourceLabels[leg.source]} · {duration(endOf(leg) - startOf(leg))}
                    <ChevronDown size={16} className="arrow" />
                  </summary>
                  <LegInfo leg={leg} prefs={prefs} />
                </details>
                <button type="button" className="text-btn" onClick={() => setEditing(i)}>
                  Edit flight {i + 1} times
                </button>
              </div>
            )}
          </div>
        )
      })}
      <div className="split">
        <button
          className="text-btn"
          type="button"
          onClick={() => change([...rows, { date: rows.at(-1)!.date, number: '' }])}
        >
          <Plus size={16} /> Add flight
        </button>
        {!rows.some((v) => v.number) && rows[0].date && (
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              change([
                { number: 'SQ25', date: rows[0].date },
                { number: 'SQ25', date: shiftDate(rows[0].date, 1) },
              ])
            }
          >
            Try SQ25 via FRA
          </button>
        )}
      </div>
      {error && <Notice kind="bad">{error}</Notice>}
      {missingFlight && (
        <FlightDetails
          number={rows[missingFlight.index].number}
          date={rows[missingFlight.index].date}
          routes={missingFlight.routes}
          dir={missingFlight.dir}
          feet={prefs.feet}
          twelve={prefs.twelve}
          onClose={() => setMissing(undefined)}
          onUse={(leg) => {
            const { index, earlier } = missingFlight
            setMissing(undefined)
            void search(customRow(index, leg), earlier)
          }}
        />
      )}
      {editing != null && (
        <Modal title={'Edit flight ' + (editing + 1)} onClose={() => setEditing(undefined)}>
          <LegReview
            leg={selected[editing]}
            prefs={prefs}
            editing
            error=""
            onBack={() => setEditing(undefined)}
            onUse={(leg) => {
              const updated = choices.map((list, i) => (i === editing ? [leg] : list))
              const next = picked.map((n, i) => (i === editing ? 0 : n))
              setRows(customRow(editing, leg))
              setChoices(updated)
              setPicked(next)
              setEditing(undefined)
              onPreview(next.map((v, k) => updated[k][v]))
            }}
          />
        </Modal>
      )}
      {busy ? (
        <button className="secondary" onClick={() => change(rows)}>
          <Wait>{busy}</Wait> · Cancel
        </button>
      ) : ready ? (
        <>
          <p className="hint">
            Check both local dates and the transfer times with your ticket. You can edit each leg in
            your itinerary.
          </p>
          <button
            className="primary"
            disabled={transfer.some((v) => v?.issue)}
            onClick={() => onUse(selected)}
          >
            Add flights to trip <ArrowRight size={17} />
          </button>
        </>
      ) : (
        <button className="primary" onClick={() => void search()}>
          <Search size={16} />
          Find flights
        </button>
      )}
      <p className="hint">
        Routes use historical observations and estimates.{' '}
        {online
          ? 'For missing or past flights, Safar also checks adsb.aero by number and date.'
          : 'Offline searches use downloaded history.'}
      </p>
    </div>
  )
}
