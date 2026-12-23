import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { DAY, MIN } from '../src/astro/math'
import { directory } from '../src/geo/places'
import { localClock, localDate } from '../src/geo/time'
import { Archive, asCallsign, optionsForFlight } from '../src/travel/archive'
import { scheduleSeason } from '../src/travel/forecast'
import { corroboratedRoutes, ticketAlternatives } from '../src/travel/findFlights'
import { endOf, startOf } from '../src/travel/path'
import {
  bucket,
  inferTiming,
  lookupService,
  projectTimetable,
  similarPaths,
  withFlightTimings,
  type AirTime,
} from '../src/travel/services'

const dir = directory(JSON.parse(readFileSync('public/data/airports.json', 'utf8')))
const load = (name: string) => gunzipSync(readFileSync('public/data/' + name + '.bin'))
const services = load('services')
const base = new Archive(load('flights/index'), async (i) => load('flights/' + i))
const from = { ...dir.airport('JFK')!, zone: 'UTC' }
const data = (number: string, date: string) => {
  const call = asCallsign(number)
  return projectTimetable(call, date, load('times/' + bucket(call)), dir)
}

test('Services with no clock observations remain airport hints', () => {
  assert.deepEqual(lookupService(services, 'ba 0117'), [['BAW117', 'LHR', 'JFK', 0]])
  assert.deepEqual(data('BA117', '2027-01-21'), [])
  assert.deepEqual(lookupService(services, 'LH401')[0], ['DLH401', 'JFK', 'FRA', 936])
  assert.equal(lookupService(services, 'LH401', true, 1).length, 1)
  assert.deepEqual(lookupService(services, 'ZZZ99999'), [])
})

test('A diversion is kept on its observed date without becoming the regular service', () => {
  const hints = lookupService(services, 'LH418')
  assert.deepEqual(hints, [['DLH418', 'FRA', 'IAD', 0]])
  const estimates = data('LH418', '2027-01-21')
  assert.ok(estimates.some((x) => x.from.code === 'RDU'))
  const { clocks, rejected } = corroboratedRoutes([], estimates, hints)
  assert.ok(rejected)
  assert.deepEqual(
    clocks.map((x) => [x.from.code, x.to.code]),
    [['FRA', 'IAD']],
  )
  const date = estimates.find((x) => x.from.code === 'RDU')!.timing.firstDate
  const dated = corroboratedRoutes([], data('LH418', date), hints)
  assert.ok(dated.clocks.some((x) => x.from.code === 'RDU' && x.timing.kind === 'dated'))
})

test('A few reversed callsigns do not suggest the opposite direction for a daily service', () => {
  const hints = lookupService(services, 'LH400')
  assert.deepEqual(hints, [['DLH400', 'FRA', 'JFK', 874]])
  const proposals = data('LH400', '2027-01-14')
  const { clocks } = corroboratedRoutes([], proposals, hints)
  assert.deepEqual(
    clocks.map((c) => c.from.code),
    ['FRA'],
  )
  const reverse = proposals.find((c) => c.from.code === 'JFK')!
  const recorded = data('LH400', reverse.timing.firstDate)
  assert.ok(
    corroboratedRoutes([], recorded, hints).clocks.some(
      (c) => c.from.code === 'JFK' && c.timing.kind === 'dated',
    ),
  )
  assert.equal(lookupService(services, 'SQ25').length, 2)
})

test('Borrowed paths retain the ticket label and cannot be mistaken for recordings of it', async () => {
  const from = dir.airport('LHR')!,
    to = dir.airport('JFK')!
  const pair = { number: '', from, to, date: '2026-12-21', preferAirline: 'BAW' }
  const choices = optionsForFlight(pair, await base.search(pair, dir))
  assert.ok(choices.some((leg) => leg.source === 'recorded'))
  const other = ticketAlternatives(choices, 'BA117', from, to)
  assert.ok(other.length > 2)
  assert.ok(other[0].evidence?.callsign.startsWith('BAW'))
  assert.ok(other.every((l) => l.evidence?.proxy && l.source === 'forecast' && l.label === 'BA117'))
  assert.ok(other.every((l) => l.notes?.some((s) => s.includes(l.evidence!.callsign))))
  assert.deepEqual(ticketAlternatives(choices, 'BA117', to, from), [])
})

test('A dated, overnight endpoint observation is distinct from a recorded trajectory', () => {
  const q = { number: 'LH401', date: '2024-08-03' }
  const [leg] = withFlightTimings(q, [], data(q.number, q.date))
  assert.equal(leg.source, 'airports')
  assert.equal(leg.evidence, undefined)
  assert.equal(leg.timing?.kind, 'dated')
  assert.equal(leg.timing?.n, 1)
  assert.equal(localClock(startOf(leg), leg.from.zone), '17:10')
  assert.equal(localDate(endOf(leg), leg.to.zone), '2024-08-04')
  assert.equal(localClock(endOf(leg), leg.to.zone), '05:38')
})

test('A path borrowed on the right airport pair uses the requested service’s times', async () => {
  const q = { number: 'LH401', date: '2027-01-22' }
  const timings = data(q.number, q.date)
  const proxies = await similarPaths(base, dir, q, [], timings)
  const [leg] = withFlightTimings(q, proxies, timings)
  assert.equal(leg.timing?.kind, 'seasonal')
  assert.equal(leg.evidence?.proxy, true)
  assert.equal(leg.evidence?.callsign, 'SIA25')
  assert.equal(leg.timing?.call, 'DLH401')
  assert.equal(leg.label, 'LH401')
  assert.equal(startOf(leg), timings[0].timing.departure)
  assert.equal(endOf(leg) - startOf(leg), timings[0].timing.durationMinutes * MIN)
  assert.ok(leg.notes?.some((v) => v.includes('SIA25')))
})

test('A flight with two sectors has two separate timing records', () => {
  const times = data('SQ25', '2024-08-03')
  assert.deepEqual(
    times
      .filter((t) => t.timing.kind === 'dated')
      .map((t) => t.from.code + '-' + t.to.code)
      .sort(),
    ['FRA-SIN', 'JFK-FRA'],
  )
  assert.ok(times.every((t) => localDate(t.timing.departure, t.from.zone) === '2024-08-03'))
})

test('Exact records take priority, clocks wrap, and large delays or slow diversions are trimmed', () => {
  const start = Date.UTC(2026, 1, 1)
  const rows: AirTime[] = [7, 5, 8, 7, 1438, 11, 45, 810, 6].map((m, i) => {
    const t = start + DAY * i + MIN * m
    return { start: t, date: localDate(t, from.zone), from, minutes: i === 6 ? 400 : 100 + (i % 3) }
  })
  const [outlier] = inferTiming('DLH401', rows[7].date, rows)
  assert.equal(outlier.kind, 'dated')
  assert.equal(outlier.departure, rows[7].start)
  const [projection] = inferTiming('DLH401', '2026-02-10', rows)
  assert.equal(projection.kind, 'recent')
  assert.equal(projection.excluded, 2)
  assert.equal(projection.n, 7)
  assert.equal(localClock(projection.departure, from.zone), '00:07')
  assert.equal(projection.durationMinutes, 101)
  const after = { ...rows[2], date: '2026-02-15', start: start + 14 * DAY + MIN * 60 }
  assert.deepEqual(inferTiming('DLH401', '2026-02-10', [...rows, after]), [projection])
  assert.equal(inferTiming('DLH401', '2023-02-15', rows)[0].kind, 'earlier-coverage')
})

test('Model respects the March and October season changes in the departure calendar', () => {
  assert.equal(scheduleSeason('2027-03-27'), '2026W')
  assert.equal(scheduleSeason('2027-03-28'), '2027S')
  assert.equal(scheduleSeason('2027-10-30'), '2027S')
  assert.equal(scheduleSeason('2027-10-31'), '2027W')
  const rows: AirTime[] = [
    '2026-04-04',
    '2026-04-06',
    '2026-04-10',
    '2026-04-11',
    '2026-12-01',
    '2026-12-02',
    '2027-03-11',
    '2027-03-16',
  ].map((date, i) => ({
    start: Date.parse(date + (i < 4 ? 'T08:30Z' : 'T09:30Z')),
    from,
    date,
    minutes: 120,
  }))
  const [winter] = inferTiming('DLH401', '2027-03-19', rows)
  const [summer] = inferTiming('DLH401', '2027-04-05', rows)
  assert.equal(winter.kind, 'recent')
  assert.equal(localClock(winter.departure, 'UTC'), '09:30')
  assert.equal(summer.kind, 'seasonal')
  assert.equal(localClock(summer.departure, 'UTC'), '08:30')
})

test('Searching a pair keeps the distinct callsigns and does not average different schedules', async () => {
  const pair = {
    number: '',
    from: dir.airport('LHR')!,
    to: dir.airport('JFK')!,
    date: '2027-06-05',
  }
  const sets = await base.search(pair, dir)
  const legs = optionsForFlight(pair, sets)
  const services = new Set(legs.map((l) => asCallsign(l.evidence!.callsign)))
  assert.ok(services.size > 1)
  assert.equal(services.size, legs.length)
  for (const leg of legs) {
    const same = sets.filter((s) => asCallsign(s.call) === asCallsign(leg.evidence!.callsign))
    assert.ok(leg.evidence!.n <= same.length)
    assert.equal(localDate(startOf(leg), leg.from.zone), pair.date)
  }
})
