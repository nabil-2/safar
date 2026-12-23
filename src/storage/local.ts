import {
  convention,
  methods,
  schools,
  highRules,
  noonRules,
  twilightRules,
  type Rules,
} from '../astro/rules'
import { clamp } from '../astro/math'
import { installed } from '../mobile/platform'
import { berlin } from '../geo/places'
import { validPoint } from '../geo/geometry'
import { validZone } from '../geo/time'
import { checked, withLayovers } from '../travel/path'
import type { Journey, Leg, Location, Place } from '../travel/types'

export type Theme = 'system' | 'day' | 'night'
export interface Prefs {
  theme: Theme
  twelve: boolean
  feet: boolean
  hijriShift: number
  rules: Rules
  place: Location
}
export const startPrefs: Prefs = {
  theme: 'system',
  twelve: false,
  feet: false,
  hijriShift: 0,
  rules: convention(),
  place: {
    ...berlin,
    altitude: berlin.ground + 1.7,
    horizon: berlin.ground,
    horizonSource: 'ground',
  },
}
const settingsKey = 'safar.settings.v1'
export function preferences(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(settingsKey) || '{}')
    const result = { ...startPrefs, ...p }
    if (
      !validPlace(result.place) ||
      !Number.isFinite(result.place.altitude) ||
      !Number.isFinite(result.place.horizon)
    )
      result.place = startPrefs.place
    result.rules = validateRules(result.rules)
    return result
  } catch {
    return startPrefs
  }
}
export function keepPrefs(p: Prefs) {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
function validPlace(p: Place) {
  return (
    p &&
    typeof p.name === 'string' &&
    validPoint(p) &&
    Number.isFinite(p.ground) &&
    typeof p.zone === 'string' &&
    validZone(p.zone) &&
    [p.code, p.icao, p.region].every((v) => v == null || typeof v === 'string')
  )
}
export function validateRules(input: Rules): Rules {
  if (
    !input ||
    ![input.method, input.high, input.school, input.noon, input.twilight].every(
      (v) => typeof v === 'string',
    ) ||
    !Object.hasOwn(methods, input.method) ||
    !Object.hasOwn(highRules, input.high) ||
    !Object.hasOwn(schools, input.school) ||
    !Object.hasOwn(noonRules, input.noon) ||
    !Object.hasOwn(twilightRules, input.twilight) ||
    ![1, 2].includes(input.shadow)
  )
    throw new Error('Unrecognized calculation settings.')
  const r = { ...convention(input.method, input.school), ...input }
  const keys = [
    'latitude',
    'whiteLatitude',
    'redAngle',
    'whiteAngle',
    'fajrAngle',
    'imsakAngle',
    'maxFajrDelay',
    'imsakLead',
    'maghribAngle',
    'fixedIsha',
    'refraction',
    'pressure',
    'temperature',
  ] as const
  if (
    keys.some((k) => !Number.isFinite(r[k])) ||
    !['proportional', 'nearest', 'reference', 'none'].includes(r.polar) ||
    !['missing', 'limit'].includes(r.portion) ||
    !['auto', 'midnight', 'estimate'].includes(r.dawnPolicy) ||
    typeof r.protectInterval !== 'boolean' ||
    typeof r.guardOffsets !== 'boolean' ||
    !['dawn', 'fajr', 'sunrise'].includes(r.nightEnd) ||
    !['double', 'yellowing', 'sunset'].includes(r.asrEnd) ||
    !['isfar', 'sunrise'].includes(r.fajrEnd) ||
    !['third', 'half', 'dawn'].includes(r.ishaEnd) ||
    !['thesis', 'standard'].includes(r.corrections) ||
    !['precaution', 'nearest', 'up', 'down'].includes(r.rounding) ||
    ![r.extraFajr, r.dip, r.ramadan].every((v) => typeof v === 'boolean') ||
    r.latitude < 0 ||
    r.latitude > 90 ||
    r.whiteLatitude < 0 ||
    r.whiteLatitude > 90 ||
    r.pressure <= 0 ||
    r.temperature <= -273
  )
    throw new Error('Invalid calculation values.')
  const margins = convention().offsets
  for (const key of Object.keys(margins) as (keyof typeof margins)[]) {
    margins[key] = clamp(Number(r.offsets?.[key]) || 0, -120, 120)
  }
  r.offsets = margins
  return r
}

export function parseJourney(text: string) {
  const item = JSON.parse(text) as Journey
  if (
    !item ||
    item.version !== 1 ||
    typeof item.name !== 'string' ||
    !Array.isArray(item.legs) ||
    !item.legs.length
  )
    throw new Error('Choose a Safar journey backup.')
  const legs = item.legs
    .filter((l) => l.source !== 'wait')
    .map((l: Leg) => {
      if (
        !validPlace(l.from) ||
        !validPlace(l.to) ||
        !Array.isArray(l.points) ||
        !['road', 'bus', 'rail', 'flight', 'track'].includes(l.mode) ||
        !['recorded', 'forecast', 'airports', 'osrm', 'railway', 'waypoints', 'import'].includes(
          l.source,
        )
      )
        throw new Error('Invalid leg or place in the saved journey.')
      const e = l.evidence
      const timing = l.timing
      if (
        timing &&
        (![timing.call, timing.firstDate, timing.lastDate].every((v) => typeof v === 'string') ||
          !['dated', 'recent', 'seasonal', 'earlier-coverage'].includes(timing.kind) ||
          (timing.departureSpread != null && !Number.isFinite(timing.departureSpread)) ||
          ![
            timing.n,
            timing.excluded,
            timing.departure,
            timing.durationMinutes,
            timing.minMinutes,
            timing.maxMinutes,
          ].every(Number.isFinite) ||
          !Number.isFinite(new Date(timing.departure).getTime()))
      )
        throw new Error('Invalid historical flight times.')
      if (
        e &&
        (!Array.isArray(e.observations) ||
          !e.observations.every((v) => typeof v === 'string') ||
          (e.donorDates != null &&
            (!Array.isArray(e.donorDates) || !e.donorDates.every((v) => typeof v === 'string'))) ||
          (e.borrowedMinutes != null && !Number.isFinite(e.borrowedMinutes)) ||
          (e.modelledMinutes != null && !Number.isFinite(e.modelledMinutes)) ||
          (e.departureSpread != null && !Number.isFinite(e.departureSpread)) ||
          typeof e.callsign !== 'string' ||
          typeof e.date !== 'string' ||
          !['adsb.aero', 'adsb.lol'].includes(e.archive) ||
          ![
            e.gapCount,
            e.gapMinutes,
            e.dropped,
            e.rejected,
            e.n,
            e.minMinutes,
            e.medianMinutes,
            e.maxMinutes,
          ].every(Number.isFinite))
      )
        throw new Error('Invalid flight details.')
      if (l.alternatives != null) {
        if (
          !Array.isArray(l.alternatives) ||
          !e ||
          l.mode !== 'flight' ||
          l.alternatives.length > 6
        )
          throw new Error('Invalid comparison paths.')
        const dates = new Set([e.date])
        for (const a of l.alternatives) {
          if (
            !a ||
            !e.observations.includes(a.date) ||
            dates.has(a.date) ||
            !['adsb.aero', 'adsb.lol'].includes(a.archive) ||
            !Array.isArray(a.points)
          )
            throw new Error('Invalid comparison flight.')
          dates.add(a.date)
          checked({ ...l, points: a.points })
        }
      }
      if (l.km != null && (!Number.isFinite(l.km) || l.km < 0)) throw new Error('Invalid distance.')
      if (
        l.directions &&
        !l.directions.every(
          (d) => Number.isFinite(d.t) && Number.isFinite(d.km) && typeof d.instruction === 'string',
        )
      )
        throw new Error('Invalid directions.')
      if (
        (l.label && typeof l.label !== 'string') ||
        (l.notes && !l.notes.every((n) => typeof n === 'string'))
      )
        throw new Error('Invalid description.')
      return checked(l)
    })
  if (!legs.length) throw new Error('No journey segments.')
  return { name: item.name, rules: validateRules(item.rules), legs: withLayovers(legs) }
}

const dbName = 'safar-journeys-v1'
let connection: Promise<IDBDatabase> | null = null
function db() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('journeys', { keyPath: 'id' })
        request.result.createObjectStore('draft')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch((e) => {
      connection = null
      throw e
    })
  return connection
}
async function request<T>(
  store: string,
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await db()
  return new Promise<T>((resolve, reject) => {
    const tx = database.transaction(store, mode)
    const result = op(tx.objectStore(store))
    tx.oncomplete = () => resolve(result.result)
    tx.onabort = () => reject(tx.error ?? Error('Device storage unavailable'))
    tx.onerror = () => reject(tx.error)
  })
}
export async function savedTrips(): Promise<Journey[]> {
  const all = installed
    ? await (await import('../mobile/trips')).nativeTrips()
    : await request<Journey[]>('journeys', 'readonly', (s) => s.getAll())
  return all.sort((a, b) => b.savedAt - a.savedAt)
}
export async function saveTrip(trip: Journey) {
  if (installed) return (await import('../mobile/trips')).saveNativeTrip(trip)
  await request('journeys', 'readwrite', (s) => s.put(trip))
}
export async function removeTrip(id: string) {
  if (installed) return (await import('../mobile/trips')).removeNativeTrip(id)
  await request('journeys', 'readwrite', (s) => s.delete(id))
}
export interface Draft {
  name: string
  legs: Leg[]
  id?: string
  rules?: Rules
}
export const readDraft = () =>
  request<Draft | undefined>('draft', 'readonly', (s) => s.get('current'))
export const storeDraft = (d: Draft) => request('draft', 'readwrite', (s) => s.put(d, 'current'))
export const makeID = () =>
  globalThis.crypto?.randomUUID?.() ??
  'trip-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
