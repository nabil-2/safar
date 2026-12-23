import test from 'node:test'
import assert from 'node:assert/strict'
import { DAY, MIN, wrap } from '../src/astro/math'
import { ephemeris, passage, solarPosition, sun } from '../src/astro/sun'
import { horizonDips } from '../src/astro/optics'
import { seasonalMinutes } from '../src/astro/season'
import { calendarKeys, convention, highRules, mainKeys, methods } from '../src/astro/rules'
import { displayTime, schedule, type Times } from '../src/astro/schedule'
import { clock, instant } from '../src/geo/time'

const berlin = { lat: 52.52, lon: 13.405, altitude: 118, horizon: 0 }
const bounds = {
  south: 52 + 20 / 60 + 17.68 / 3600,
  north: 52 + 40 / 60 + 31.83 / 3600,
  west: 13 + 5 / 60 + 18.04 / 3600,
  east: 13 + 45 / 60 + 40.18 / 3600,
}
const date = Date.parse('2024-09-16T12:00Z')
const rules = convention()

function ordered(day: Times) {
  let last = -Infinity
  for (const k of mainKeys) {
    const t = day[k].time
    assert.ok(t != null && t > last, k + ' out of order: ' + JSON.stringify(day))
    last = t
  }
}

test('Worked Berlin example, equations 4.100–113 and table 6.2', () => {
  const northWest = { lat: bounds.north, lon: bounds.west }
  const noon = passage(date, northWest.lon)
  assert.ok(Math.abs(sun(noon).equation * 60 - 319.09) < 0.01)
  const setTime = Date.parse('2024-09-16T17:24:33.640Z')
  const s = solarPosition(setTime, northWest)
  assert.ok(Math.abs(s.dec * 3600 - (2 * 3600 + 15 * 60 + 5.83)) < 0.01)
  assert.ok(Math.abs(s.altitude + 1.59) < 0.005)
  const day = schedule(berlin, date, rules, bounds)
  assert.ok(Math.abs(day.sunset.time! - setTime) < 200)
  const times = calendarKeys.map((k) => clock(displayTime(day, k, rules), 'Europe/Berlin'))
  assert.equal(
    times.join(' '),
    '04:29 04:46 05:41 06:41 07:20 11:56 12:53 13:09 16:30 17:21 18:41 19:25 20:19 21:16 21:31 22:26 23:58',
  )
})

test('Six-hour interpolation preserves the solar solution across RA wrap', () => {
  for (let i = 0; i < 366; i += 3) {
    const t = Date.UTC(2024, 0, 1) + i * DAY + 213 * MIN
    const a = ephemeris(t),
      b = sun(t)
    assert.ok(Math.abs(a.dec - b.dec) * 3600 < 0.001)
    assert.ok(Math.abs(wrap(a.ra - b.ra)) * 3600 < 0.001)
    assert.ok(Math.abs(a.equation - b.equation) < 0.00001)
  }
})

test('Fajr is still reached on one edge of Berlin on both sides of the summer transition', () => {
  for (const [date, expected] of [
    ['2024-05-18', '01:18'],
    ['2024-07-25', '01:29'],
  ]) {
    const times = schedule(berlin, Date.parse(date + 'T12:00Z'), rules, bounds)
    assert.equal(times.fajr.basis, 'solar')
    assert.equal(clock(displayTime(times, 'fajr', rules), 'Europe/Berlin'), expected)
  }
})

test('Plateau, mountain and airliner at the same latitude', () => {
  const mountain = { lat: 39.9, lon: 41.25, altitude: 3300, horizon: 2000 }
  assert.ok(Math.abs(horizonDips(mountain).geometric - 1.16) < 0.01)
  const plateau = schedule({ ...mountain, altitude: 2000 }, date, rules)
  const atTop = schedule(mountain, date, rules)
  const inFlight = schedule({ ...mountain, altitude: 11000 }, date, rules)
  for (const key of ['sunrise', 'fajr'] as const) {
    assert.ok(inFlight[key].time! < atTop[key].time!)
    assert.ok(atTop[key].time! < plateau[key].time!)
  }
  assert.ok(inFlight.maghrib.time! > atTop.maghrib.time!)
  assert.ok(atTop.maghrib.time! > plateau.maghrib.time!)
  assert.equal(atTop.asr.time, plateau.asr.time)
  const disabled = schedule(mountain, date, { ...rules, dip: false })
  assert.equal(disabled.sunset.time, plateau.sunset.time)
  const below = schedule({ ...berlin, altitude: -420, horizon: -420 }, date, rules)
  ordered(below)
})

test('Sunset and sunrise have the right sign of vertical motion', () => {
  for (const lat of [-52, 0, 20, 59]) {
    const site = { ...berlin, lat }
    const day = schedule(site, date, rules)
    const dh = (t: number) =>
      solarPosition(t + MIN, site).altitude - solarPosition(t - MIN, site).altitude
    assert.ok(dh(day.sunrise.time!) > 0)
    assert.ok(dh(day.sunset.time!) < 0)
  }
})

test('Each convention computes locally, with independent school and twilight settings', () => {
  for (const method of Object.keys(methods)) {
    const c = convention(method)
    const day = schedule(berlin, date, c)
    ordered(day)
    assert.ok(day.asr2.time! > day.asr1.time!)
    const late = schedule(berlin, date, { ...c, shadow: 2, twilight: 'white' })
    assert.equal(late.asr.time, late.asr2.time! + c.offsets.asr * MIN)
    assert.equal(late.isha.time, late.white.time)
  }
  const fixed = schedule(berlin, date, { ...convention('makkah'), ramadan: true })
  assert.equal(fixed.isha.time! - fixed.sunset.time!, 120 * MIN)
  const r = { ...rules, offsets: { ...rules.offsets, asr: 10 } }
  assert.equal(
    schedule(berlin, date, r).asr.time! - schedule(berlin, date, rules).asr.time!,
    10 * MIN,
  )
})

test('Seasonal and latitude estimates are distinguishable from measured twilight', () => {
  const t = instant('2024-06-21', '12:00', 'Europe/Berlin')
  const d = schedule(berlin, t, rules)
  const lat = schedule(berlin, t, { ...rules, high: 'reference' })
  assert.equal(d.isha.basis, 'seasonal')
  assert.equal(lat.isha.basis, 'reference')
  assert.notEqual(lat.isha.time, d.isha.time)
  assert.equal(d.imsak.basis, 'midnight')
  assert.equal(schedule(berlin, t, { ...rules, high: 'none' }).isha.time, null)
  for (const high of Object.keys(highRules) as (keyof typeof highRules)[]) {
    const times = schedule(berlin, t, { ...rules, high })
    assert.ok(times.isha.time == null || times.isha.time > times.maghrib.time!)
  }
})

test('Polar day, night and twilight, including both exact poles', () => {
  for (const lat of [-90, -89.999, -82, -70, -66, -63, -55, 55, 63, 66, 70, 82, 89.999, 90]) {
    for (const altitude of [0, 11000]) {
      const o = { lat, altitude, lon: 0, horizon: 0 }
      for (const month of [0, 2, 5, 8, 11]) {
        const t = Date.UTC(2026, month, 21, 12)
        ordered(schedule(o, t, rules))
      }
      if (Math.abs(lat) > 75) {
        const midsummer = Date.UTC(2026, lat > 0 ? 5 : 11, 21, 12)
        const d = schedule(o, midsummer, { ...rules, high: 'none' })
        assert.equal(d.sunrise.time, null)
        assert.equal(d.maghrib.time, null)
        const est = schedule(o, midsummer, rules)
        assert.equal(est.sunrise.basis, 'polar')
        assert.equal(est.maghrib.basis, 'polar')
      }
    }
  }
})

test('Invalid observer input cannot turn into a plausible schedule', () => {
  assert.throws(() => schedule({ ...berlin, lat: 91 }, date, rules))
  assert.throws(() => schedule({ ...berlin, altitude: NaN }, date, rules))
})

test('Seasonal twilight curves use local winter in both hemispheres', () => {
  const june = Date.UTC(2026, 5, 21, 12)
  const december = Date.UTC(2026, 11, 21, 12)
  for (const [t, lat] of [
    [june, -55],
    [december, 55],
  ]) {
    assert.ok(Math.abs(seasonalMinutes(t, lat, 0, true) - 103.65) < 1e-8)
    assert.ok(Math.abs(seasonalMinutes(t, lat, 0, false) - 100.6) < 1e-8)
  }
  assert.equal(seasonalMinutes(june, 0, 0, false), 75)
  const r = convention('moonsighting')
  const site = { ...berlin, lon: 0, lat: 59 }
  const d = schedule(site, june, r)
  const next = schedule(site, june + DAY, r)
  const seventh = (next.sunrise.time! - d.sunset.time!) / 7
  assert.equal(d.isha.basis, 'moonsighting')
  assert.ok(Math.abs(d.isha.time! - d.sunset.time! - seventh) < 1)
  assert.ok(Math.abs(next.sunrise.time! - next.fajr.time! - seventh) < 1)
})

test('An alternative dawn rule takes effect even with the thesis corrections enabled', () => {
  const t = Date.UTC(2026, 5, 21, 12)
  const r = { ...rules, high: 'seventh' as const }
  const d = schedule(berlin, t, r)
  assert.equal(d.fajr.basis, 'fraction')
  const midnight = schedule(berlin, t, { ...r, dawnPolicy: 'midnight' })
  assert.equal(midnight.imsak.basis, 'midnight')
  assert.ok(d.fajr.time! > midnight.fajr.time!)
  const estimates = schedule(berlin, t, { ...rules, dawnPolicy: 'estimate' })
  assert.equal(estimates.imsak.basis, 'seasonal')
})

test('When a fixed Isha reaches dawn the short-night safeguard is explicit and optional', () => {
  const site = { ...berlin, lat: -80, lon: 0, altitude: 0 }
  const t = Date.UTC(2026, 9, 15, 12)
  const r = convention('makkah')
  const safe = schedule(site, t, r)
  const next = schedule(site, t + DAY, r)
  const fixed = schedule(site, t, { ...r, protectInterval: false })
  assert.equal(safe.isha.basis, 'short-night')
  assert.ok(safe.isha.time! < next.fajr.time!)
  assert.equal(fixed.isha.time! - fixed.sunset.time!, 90 * MIN)
  assert.equal(fixed.isha.conflict, true)
})

test('Dusk and preset margins preserve sequence in southern summers and short northern days', () => {
  for (const [lat, month, day] of [
    [-86, 2, 12],
    [-86, 3, 9],
    [86, 0, 8],
    [-80, 7, 27],
    [63, 5, 11],
  ]) {
    for (const altitude of [0, 11000]) {
      for (const method of Object.keys(methods)) {
        const t = Date.UTC(2026, month, day, 12)
        const r = convention(method)
        ordered(schedule({ lat, altitude, lon: 0, horizon: 0 }, t, r))
      }
    }
  }
  const site = { lat: 86, altitude: 0, lon: 0, horizon: 0 }
  const t = Date.UTC(2026, 0, 8, 12)
  const r = convention('dubai')
  assert.equal(schedule(site, t, r).sunrise.skippedOffset, true)
  assert.equal(schedule(site, t, { ...r, guardOffsets: false }).sunrise.conflict, true)
  const r2 = convention('tehran')
  const place = { ...site, lat: -86 }
  const summer = Date.UTC(2026, 2, 12, 12)
  assert.equal(schedule(place, summer, { ...r2, high: 'none' }).maghrib.time, null)
  assert.equal(schedule(place, summer, r2).maghrib.basis, 'fraction')
})
