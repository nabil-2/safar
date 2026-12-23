import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, BellRing, Check } from 'lucide-react'
import { App } from '@capacitor/app'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { Journey } from '../travel/types'
import type { Prefs } from '../storage/local'
import { firstTime } from '../travel/path'
import { clock, dateLabel, localDate, zoneLabel } from '../geo/time'
import { names } from '../astro/rules'
import { errorText, Modal, Notice, Switch, useNow, Wait } from '../ui/common'
import { android } from './platform'
import { daily, defaultOption, leads, limit, reminderPlan, type AlertChoices } from './reminderPlan'
import { denied, changeExact, permission, refresh, type ReminderState } from './reminders'

interface Props {
  trips: Journey[]
  prefs: Prefs
  target?: string
  close: () => void
  toast: (text: string) => void
  onActive: (ids: string[]) => void
}

export default function Reminders(props: Props) {
  const { trips, prefs, target, toast, close, onActive } = props
  const [state, set] = useState<ReminderState>()
  const [version, bump] = useState(0)
  const [failure, setFailure] = useState('')
  const day = localDate(useNow(60000), prefs.place.zone)
  const active = useRef(trips)
  active.current = trips
  const apply = (value: ReminderState) => {
    set(value)
    onActive(value.enabled ? Object.keys(value.choices) : [])
    setFailure('')
  }
  useEffect(() => {
    const resume = App.addListener('resume', () => bump((v) => v + 1))
    const tap = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      ({ notification }) => {
        const data = notification.extra
        const source = data?.source
        if (source !== daily && !active.current.some((j) => j.id === source)) return
        for (const modal of Array.from(document.querySelectorAll('dialog[open]')).reverse()) {
          modal.dispatchEvent(new Event('cancel', { cancelable: true }))
        }
        window.location.hash =
          source === daily ? 'today' : 'saved/' + source + '/' + Number(data.crossing)
      },
    )
    return () => {
      void resume.then((handle) => handle.remove())
      void tap.then((handle) => handle.remove())
    }
  }, [])
  useEffect(() => {
    let live = true
    void refresh(trips, prefs)
      .then((result) => {
        if (live) apply(result)
      })
      .catch(() => {
        if (!live) return
        const text = 'Could not refresh prayer reminders. Check your notification settings.'
        toast(text)
        setFailure(text)
      })
    return () => {
      live = false
    }
  }, [trips, prefs, version, day])
  if (!target) return null
  if (failure || !state)
    return (
      <Modal title="Prayer reminders" onClose={close}>
        {failure ? (
          <>
            <Notice kind="bad">{failure}</Notice>
            <button className="secondary" onClick={() => bump((v) => v + 1)}>
              Retry
            </button>
          </>
        ) : (
          <Wait>Checking reminders</Wait>
        )}
      </Modal>
    )
  return (
    <Editor
      {...props}
      key={target}
      current={state}
      save={async (selection) => {
        const next = await refresh(trips, prefs, selection)
        apply(next)
        toast(
          next.enabled && next.plan.scheduled.length
            ? 'Scheduled ' +
                next.plan.scheduled.length +
                ' offline reminder' +
                (next.plan.scheduled.length === 1 ? '.' : 's.')
            : 'Reminder settings saved.',
        )
        close()
      }}
    />
  )
}

function Editor({
  current,
  save,
  target,
  trips,
  prefs,
  close,
}: Props & {
  current: ReminderState
  save: (choices: AlertChoices) => Promise<void>
}) {
  const [source, select] = useState(target ?? daily)
  const [choices, set] = useState(current.choices)
  const [busy, working] = useState(false)
  const [error, setError] = useState('')
  const minute = Math.floor(useNow(15000) / 60000)
  const plan = useMemo(
    () => reminderPlan(prefs, trips, choices, Date.now()),
    [prefs, trips, choices, minute],
  )
  const option = choices[source]
  const next = plan.scheduled.find((t) => t.source === source)
  const later = plan.later.some((t) => t.source === source)
  const count = plan.scheduled.filter((t) => t.source === source).length
  const changed = (lead: number, sunrise: boolean) =>
    set({ ...choices, [source]: { lead, sunrise } })
  const commit = async () => {
    try {
      working(true)
      setError('')
      if (Object.keys(choices).length) await permission()
      await save(choices)
    } catch (e) {
      setError(errorText(e))
    } finally {
      working(false)
    }
  }
  return (
    <Modal
      title="Prayer reminders"
      subtitle="Scheduled on this device"
      onClose={close}
      footer={
        <>
          <button className="text-btn" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy} onClick={() => void commit()}>
            {busy ? (
              <Wait>Saving</Wait>
            ) : (
              <>
                <Check size={16} /> Save reminders
              </>
            )}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <label className="form-field">
          <span>Reminders for</span>
          <select value={source} onChange={(e) => select(e.target.value)}>
            <option value={daily}>
              Daily · {prefs.place.name}
              {choices[daily] ? ' · On' : ''}
            </option>
            {trips.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name} · {dateLabel(firstTime(j.legs), j.legs[0].from.zone, true)}
                {choices[j.id] ? ' · On' : ''}
              </option>
            ))}
          </select>
        </label>
        <Switch
          title={source === daily ? 'Daily prayers' : 'Trip prayers'}
          hint={
            source === daily
              ? 'Uses the location and rules on Today. Pauses during trips with reminders.'
              : 'Uses the prayer timeline saved with this trip, even across time zones.'
          }
          checked={!!option}
          onChange={(v) => {
            if (v) set({ ...choices, [source]: defaultOption })
            else {
              const next = { ...choices }
              delete next[source]
              set(next)
            }
          }}
        />
        {option && (
          <>
            <label className="form-field">
              <span>Notify me</span>
              <select
                value={option.lead}
                onChange={(e) => changed(Number(e.target.value), option.sunrise)}
              >
                {leads.map((n) => (
                  <option key={n} value={n}>
                    {n ? n + ' minutes before' : 'At prayer time'}
                  </option>
                ))}
              </select>
            </label>
            <Switch
              title="Include sunrise"
              checked={option.sunrise}
              onChange={(v) => changed(option.lead, v)}
            />
            {next ? (
              <div className="subpanel stack-sm">
                <h3>
                  <BellRing size={17} /> {count} upcoming {count === 1 ? 'reminder' : 'reminders'}
                </h3>
                <p>
                  Next alert for {names[next.key]} · {dateLabel(next.fire, next.zone)} at{' '}
                  {clock(next.fire, next.zone, prefs.twelve)} {zoneLabel(next.fire, next.zone)}
                </p>
                {source !== daily && zoneLabel(next.fire, next.zone) !== 'UTC' && (
                  <small>{clock(next.fire, 'UTC')} UTC · Based on the planned route</small>
                )}
              </div>
            ) : (
              !later && <Notice>No upcoming reminders here. Check your dates and lead time.</Notice>
            )}
            {android && !current.precise && (
              <div className="subpanel stack-sm">
                <h3>
                  <Bell size={17} /> Android timing
                </h3>
                <p>
                  Android may delay alerts. For more precise timing, allow Alarms & reminders, then
                  save.
                </p>
                <button
                  className="secondary"
                  onClick={() => void changeExact().catch((e) => setError(errorText(e)))}
                >
                  Open alarm settings
                </button>
              </div>
            )}
          </>
        )}
        {!!plan.later.length && (
          <Notice>
            Only the next {limit} alerts across all trips and daily prayers will be scheduled.
            Reopen Safar as you travel to add later alerts.
          </Notice>
        )}
        {error ? (
          <Notice kind="bad">{error}</Notice>
        ) : (
          !current.enabled && Object.keys(current.choices).length > 0 && <Notice>{denied}</Notice>
        )}
        <p className="hint">
          Daily alerts cover today and the next six days. Reopen Safar each week to renew them. Save
          a trip to add its reminders here.
        </p>
        <p className="hint">
          Timing is estimated. Reverse crossings, overlaps and clock changes are excluded. Your
          device may silence or delay alerts.
        </p>
      </div>
    </Modal>
  )
}
