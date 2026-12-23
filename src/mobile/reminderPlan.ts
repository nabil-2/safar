import { MIN } from '../astro/math'
import { mainKeys, names, type PrayerKey } from '../astro/rules'
import { displayTime, schedule } from '../astro/schedule'
import { candidates, clock, localDate, shiftDate } from '../geo/time'
import type { Prefs } from '../storage/local'
import { firstTime, lastTime } from '../travel/path'
import type { Journey } from '../travel/types'

export type AlertOption = { lead: number; sunrise: boolean }
export type AlertChoices = Partial<Record<string, AlertOption>>
export type AlertTime = {
  source: string
  key: PrayerKey
  time: number
  fire: number
  zone: string
  lead: number
  crossing?: number
}
export const daily = 'daily'
export const limit = 60
export const leads = [0, 5, 10, 15, 30, 60]
export const defaultOption: AlertOption = { lead: 0, sunrise: false }
export function storedChoices(data: string | null, trips: Journey[]): AlertChoices {
  const raw = JSON.parse(data || '{}')
  const result: AlertChoices = {}
  for (const id of [daily, ...trips.map((t) => t.id)]) {
    const value = raw?.[id]
    if (leads.includes(value?.lead) && typeof value.sunrise === 'boolean') result[id] = value
  }
  return result
}

export function reminderPlan(prefs: Prefs, trips: Journey[], selected: AlertChoices, now: number) {
  const events: AlertTime[] = []
  const active = trips.filter((t) => selected[t.id])
  function add(option: AlertOption, event: Omit<AlertTime, 'fire' | 'lead'>) {
    if (event.key === 'sunrise' && !option.sunrise) return
    const fire = event.time - option.lead * MIN
    if (!Number.isFinite(fire) || fire <= now + 2000) return
    events.push({ ...event, fire, lead: option.lead })
  }
  for (const trip of active) {
    for (const e of trip.events) {
      const key = mainKeys.find((k) => k === e.key)
      if (!key || e.direction !== 'forward' || e.conflict || e.skippedOffset) continue
      add(selected[trip.id]!, {
        source: trip.id,
        key,
        time: e.display,
        crossing: e.t,
        zone: e.zone,
      })
    }
  }
  const option = selected[daily]
  if (option) {
    const { place, rules } = prefs
    const { zone } = place
    const today = localDate(now, zone)
    const until = shiftDate(today, 7)
    const away = active.map((t) => [firstTime(t.legs), lastTime(t.legs)])
    // Include adjacent solar days when an event falls on the other side of midnight.
    for (let day = -1; day <= 7; day++) {
      const anchor = candidates(shiftDate(today, day), '12:00', zone)[0]
      if (anchor == null) continue
      const times = schedule(place, anchor, rules)
      for (const key of mainKeys) {
        const time = displayTime(times, key, rules)
        if (time == null || times[key].conflict || localDate(time, zone) >= until) continue
        if (away.some(([from, to]) => time >= from && time <= to)) continue
        add(option, { source: daily, key, time, zone })
      }
    }
  }
  events.sort((a, b) => a.fire - b.fire || a.source.localeCompare(b.source))
  const seen = new Set<string>()
  const distinct = events.filter((e) => {
    const code = [e.source, e.key, e.fire].join('/')
    if (seen.has(code)) return false
    seen.add(code)
    return true
  })
  return { scheduled: distinct.slice(0, limit), later: distinct.slice(limit) }
}

export function notifications(plan: ReturnType<typeof reminderPlan>, precise: boolean) {
  const ids = new Set<number>()
  return plan.scheduled.map((e) => {
    // Android identifies each alarm by a signed 32-bit integer. Keep IDs stable
    // across app launches, including when a timezone or flight schedule changes.
    let id = 17
    const key = [e.source, e.key, e.fire, e.time, e.crossing, precise].join('/')
    for (let i = 0; i < key.length; i++) id = (Math.imul(id, 31) + key.charCodeAt(i)) & 0x7fffffff
    while (!id || ids.has(id)) id = (id + 1) & 0x7fffffff
    ids.add(id)
    return {
      id,
      title: names[e.key] + (e.lead ? ' in ' + e.lead + ' minutes' : ''),
      body:
        (e.source === daily ? 'Selected place' : 'On your route') +
        ' · Estimated time ' +
        clock(e.time, 'UTC') +
        ' UTC',
      extra: { source: e.source, crossing: e.crossing },
      schedule: { at: new Date(e.fire), allowWhileIdle: true },
      isExactNotification: precise,
      foreground: true,
    }
  })
}
