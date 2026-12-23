import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY, MIN } from '../src/astro/math'
import { mainKeys } from '../src/astro/rules'
import { displayTime, schedule } from '../src/astro/schedule'
import { berlin } from '../src/geo/places'
import { hijriLabel, localDate } from '../src/geo/time'
import { startPrefs } from '../src/storage/local'
import { crossingTimes } from '../src/travel/events'
import type { Journey } from '../src/travel/types'
import { chunks } from '../src/mobile/text'
import {
  defaultOption,
  limit,
  notifications,
  reminderPlan,
  storedChoices,
} from '../src/mobile/reminderPlan'

const now = Date.parse('2026-03-26T23:00:00Z')
function dayTrip(): Journey {
  const day = Date.parse('2026-03-28T23:00:00Z')
  const points = [day, day + DAY].map((t) => ({ ...startPrefs.place, t }))
  const legs: Journey['legs'] = [
    { from: berlin, to: berlin, mode: 'track', source: 'import', points },
  ]
  const rules = startPrefs.rules
  return {
    id: 'berlin',
    version: 1,
    rules,
    legs,
    name: 'A private trip',
    savedAt: now,
    events: crossingTimes(legs, rules),
  }
}

test('numeric Islamic calendar parts work with truncated Android locale data', () => {
  const date = Date.parse('2026-12-23T12:00Z')
  assert.equal(hijriLabel(date, 'Europe/Berlin'), '14 Rajab 1448 AH')
  assert.equal(hijriLabel(date, 'Europe/Berlin', 1), '15 Rajab 1448 AH')
})

test('native file chunks preserve Unicode at the bridge size boundary', () => {
  const body = 'a🛫سلام🚆🗺️𐐷𐐷'.repeat(175)
  for (const n of [2, 3, 7, 12, 99, 1024]) {
    const split = [...chunks(body, n)]
    assert.equal(split.join(''), body)
    assert.ok(split.every((s) => s.length <= n && Buffer.from(s).toString() === s))
  }
  assert.deepEqual([...chunks('')], [''])
  assert.throws(() => [...chunks(body, 1)])
})

test('daily notifications match the displayed day through a DST boundary', () => {
  const plan = reminderPlan(startPrefs, [], { daily: { lead: 10, sunrise: true } }, now)
  assert.equal(plan.scheduled.length, 42)
  for (const day of [27, 28, 29, 30, 31]) {
    const noon = Date.parse('2026-03-' + day + 'T12:00Z')
    const times = schedule(startPrefs.place, noon, startPrefs.rules)
    const group = plan.scheduled.filter(
      (e) => localDate(e.time, e.zone) === localDate(noon, e.zone),
    )
    assert.deepEqual(
      group.map((e) => e.key),
      mainKeys,
    )
    for (const e of group)
      assert.equal(e.fire + 10 * MIN, displayTime(times, e.key, startPrefs.rules))
  }
  assert.equal(reminderPlan(startPrefs, [], {}, now).scheduled.length, 0)
})

test('trip reminders replace concurrent daily ones and skip spurious crossings', () => {
  const j = dayTrip()
  const e = j.events.find((e) => e.key === 'fajr')!
  assert.ok(e)
  j.events.push(
    ...[
      { ...e, direction: 'reverse' as const },
      { ...e, direction: 'rule-change' as const },
      { ...e, conflict: true },
      { ...e, skippedOffset: true },
    ].map((v, i) => ({ ...v, display: v.display + (i + 1) * MIN })),
  )
  const selected = { daily: defaultOption, [j.id]: { lead: 15, sunrise: false } }
  const { scheduled } = reminderPlan(startPrefs, [j], selected, now)
  const travel = scheduled.filter((e) => e.source === j.id)
  assert.deepEqual(
    travel.map((e) => e.key),
    ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'],
  )
  assert.equal(travel[0].fire, e.display - 15 * MIN)
  assert.equal(travel[0].crossing, e.t)
  assert.ok(
    scheduled.every((e) => e.source !== 'daily' || localDate(e.time, e.zone) !== '2026-03-29'),
  )
  assert.ok(
    reminderPlan(startPrefs, [j], selected, e.display).scheduled.every((a) => a.fire > e.display),
  )
  assert.deepEqual(storedChoices(JSON.stringify(selected), []), { daily: defaultOption })
  assert.deepEqual(storedChoices('{"daily":{"lead":-10,"sunrise":false}}', []), {})
})

test('the mobile queue is bounded, stable and free of private itinerary fields', () => {
  const j = dayTrip()
  const original = j.events.find((e) => e.key === 'dhuhr')!
  j.events = Array.from({ length: 85 }, (_, i) => ({
    ...original,
    t: original.t + i * DAY,
    display: original.display + i * DAY,
  }))
  const plan = reminderPlan(startPrefs, [j], { [j.id]: defaultOption }, now)
  assert.equal(plan.scheduled.length, limit)
  assert.equal(plan.later.length, 85 - limit)
  const alerts = notifications(plan, false)
  assert.deepEqual(alerts, notifications(plan, false))
  assert.equal(new Set(alerts.map((a) => a.id)).size, limit)
  assert.ok(
    alerts.every(
      (a) =>
        a.id > 0 && a.id <= 2147483647 && !a.body.includes(j.name) && !a.body.includes(berlin.name),
    ),
  )
  assert.equal(alerts[0].schedule.at.toISOString(), new Date(original.display).toISOString())
  assert.notEqual(alerts[0].id, notifications(plan, true)[0].id)
})
