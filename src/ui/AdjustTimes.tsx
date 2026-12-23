import { useState } from 'react'
import { ArrowRight, Clock3 } from 'lucide-react'
import { MIN } from '../astro/math'
import { candidates, duration } from '../geo/time'
import { startOf, endOf } from '../travel/path'
import { reschedule } from '../travel/reschedule'
import type { Leg } from '../travel/types'
import { DateTime, stamp, displayName, type Stamp } from './Leg'
import { Modal, Switch, errorText, Notice } from './common'

interface Props {
  route: Leg[]
  at: number
  onChange: (legs: Leg[]) => void
  onClose: () => void
}
const utc = (s: Stamp) => candidates(s.date, s.clock, s.zone)[+s.late]
export function AdjustTimes({ route, at, onChange, onClose }: Props) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      route.findIndex((l) => endOf(l) >= at),
    ),
  )
  const leg = route[index]
  const [depart, setDepart] = useState(() => stamp(startOf(leg), leg.from.zone))
  const [arrive, setArrive] = useState(() => stamp(endOf(leg), leg.to.zone))
  const [edited, setEdited] = useState(false)
  const [shiftAll, setShiftAll] = useState(false)
  const [error, setError] = useState('')
  const a = utc(depart),
    b = utc(arrive)
  const durationMs = endOf(leg) - startOf(leg)
  const later = index + 1 < route.length
  const gap = later ? startOf(route[index + 1]) - b : 0
  const preserveSeconds = (t: number, original: number) =>
    t === Math.floor(original / MIN) * MIN ? original : t
  const apply = () => {
    try {
      const start = preserveSeconds(a, startOf(leg))
      const end = edited ? preserveSeconds(b, endOf(leg)) : start + durationMs
      onChange(reschedule(route, index, start, end, shiftAll))
    } catch (e) {
      setError(errorText(e))
    }
  }
  const choose = (i: number) => {
    const l = route[i]
    setIndex(i)
    setDepart(stamp(startOf(l), l.from.zone))
    setArrive(stamp(endOf(l), l.to.zone))
    setEdited(false)
    setError('')
    setShiftAll(false)
  }
  const begin = (v: Stamp) => {
    setDepart(v)
    setError('')
    const t = utc(v)
    if (t != null && !edited)
      setArrive(stamp(preserveSeconds(t, startOf(leg)) + durationMs, leg.to.zone))
  }
  const shift = (ms: number) => {
    if (a == null || b == null) return
    setDepart(stamp(a + ms, leg.from.zone))
    setArrive(stamp(b + ms, leg.to.zone))
    setError('')
  }
  const valid = a != null && b != null && b > a
  return (
    <Modal
      title="Adjust trip times"
      onClose={onClose}
      footer={
        <button
          className="primary"
          disabled={!valid || (later && !shiftAll && gap < 0)}
          onClick={apply}
        >
          Recalculate trip <ArrowRight size={17} />
        </button>
      }
    >
      <div className="form-stack">
        {route.length > 1 ? (
          <label className="form-field">
            <span>Leg to change</span>
            <select value={index} onChange={(e) => choose(Number(e.target.value))}>
              {route.map((item, k) => (
                <option key={k} value={k}>
                  {k + 1} · {displayName(item)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <strong>{displayName(leg)}</strong>
        )}
        <p className="hint">
          Use the local clocks at both ends. Changing departure keeps the trip length until you edit
          arrival. {leg.mode === 'flight' ? 'Use takeoff and landing times when available.' : ''}
        </p>
        <DateTime title="New departure" value={depart} zoneEdit={false} onChange={begin} />
        <div className="btns shift-choices">
          <button className="secondary" onClick={() => begin(stamp(Date.now(), leg.from.zone))}>
            <Clock3 size={15} /> Now
          </button>
          {[15, 30, 60].map((minutes) => (
            <button
              key={minutes}
              className="secondary"
              disabled={!valid}
              onClick={() => shift(minutes * MIN)}
            >
              +{minutes} min
            </button>
          ))}
        </div>
        <DateTime
          title="New arrival"
          value={arrive}
          zoneEdit={false}
          onChange={(v) => {
            setEdited(true)
            setError('')
            setArrive(v)
          }}
        />
        {valid ? (
          <small>Travel time · {duration(b - a)}</small>
        ) : (
          <Notice kind="bad">Enter a valid departure and a later arrival.</Notice>
        )}
        {later && (
          <Switch
            title="Move later legs too"
            hint="Shift all following departures and arrivals by the same change in arrival time, keeping your layovers."
            checked={shiftAll}
            onChange={(v) => {
              setShiftAll(v)
              setError('')
            }}
          />
        )}
        {later &&
          valid &&
          !shiftAll &&
          (gap < 0 ? (
            <Notice kind="bad">
              The next leg would depart before you arrive. Adjust the dates or move later legs too.
            </Notice>
          ) : (
            <small>Time to next departure · {duration(gap)}</small>
          ))}
        {error && <Notice kind="bad">{error}</Notice>}
        <p className="hint">
          Safar keeps the path and heights and solves the prayer crossings again. Saved trips only
          change when you save the new result.
        </p>
      </div>
    </Modal>
  )
}
