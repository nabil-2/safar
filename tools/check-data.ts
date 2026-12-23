/** Stream through every optional data file with the same delta conventions
 * as the app. No network access or original receiver files are needed. */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { asCallsign, TrackIndex } from '../src/travel/archive'
import { bucket, type Timetable } from '../src/travel/services'

const root = 'public/data/'
const unpack = (name: string) => gunzipSync(readFileSync(root + name + '.bin'))
const rows = <T>(name: string) => JSON.parse(unpack(name).toString()) as T
const check = (v: boolean, name: string) => {
  if (!v) throw new Error('Bad data in ' + name)
}
const a = JSON.parse(readFileSync(root + 'airports.json', 'utf8')) as [string, string][]
const airports = new Set(a.map((v) => v[0]).filter(Boolean))
const endpoint = (origin: string, destination: string) =>
  airports.has(origin) && airports.has(destination) && origin !== destination
const validCall = /^[A-Z]{3}[0-9][A-Z0-9]{0,4}$/
const allPairs = new Set<string>()
let flights = 0,
  samples = 0,
  gap = 0
for (const collection of ['flights/', 'flights/07/']) {
  const index = new TrackIndex(unpack(collection + 'index'))
  assert.ok(index.length > 0)
  let prior = ''
  const count = Math.ceil(index.length / 512)
  const pairs = new Set<string>()
  assert.equal(readdirSync(root + collection).filter((n) => /^\d+\.bin$/.test(n)).length, count)
  for (let block = 0; block < count; block++) {
    const name = collection + block
    const paths = rows<number[][]>(name)
    check(paths.length === Math.min(512, index.length - 512 * block), name)
    for (const [offset, path] of paths.entries()) {
      const [call, from, to, start, duration] = index.row(block * 512 + offset)
      check(endpoint(from, to) && validCall.test(call), name + ' ' + [call, from, to])
      check(prior <= call, name + ' unsorted index')
      prior = call
      check(Number.isSafeInteger(start) && duration >= 600 && duration <= 72000, name)
      check(path.length >= 48 && path.length % 4 === 0 && path[0] === 0, name)
      let lat = 0,
        lon = 0,
        z = 0,
        elapsed = 0
      for (let i = 0; i < path.length; i += 4) {
        const dt = path[i]
        elapsed += Math.abs(dt)
        lat += path[i + 1]
        lon += path[i + 2]
        z += path[i + 3]
        if (dt < 0) gap++
        samples++
        check(
          Number.isSafeInteger(dt) &&
            (!i || dt !== 0) &&
            Math.abs(lat) <= 90000 &&
            Math.abs(lon) <= 180000 &&
            z >= -500 &&
            z <= 15700,
          name,
        )
      }
      check(elapsed === duration, name)
      pairs.add(from + to)
      allPairs.add(from + to)
      flights++
    }
  }
  console.log(collection, index.length, 'tracks,', pairs.size, 'pairs,', count, 'data files')
}
console.log(
  flights,
  'flights,',
  samples,
  'positions,',
  gap,
  'flagged gaps,',
  allPairs.size,
  'pairs',
)

const hints = unpack('services')
const read = (start: number, n: number) =>
  hints.toString('ascii', start, start + n).replace(/\0+$/, '')
const indexed = new Map<string, number>()
let last = ''
assert.equal(hints.length % 16, 0)
for (let i = 0; i < hints.length; i += 16) {
  const call = read(i, 8),
    from = read(i + 8, 3),
    to = read(i + 11, 3),
    count = hints.readUInt16BE(i + 14)
  const key = call + '/' + from + to
  check(validCall.test(call) && call === asCallsign(call) && endpoint(from, to) && key > last, key)
  last = key
  if (count) {
    check(count >= 3, key)
    indexed.set(key, count)
  }
}
console.log(hints.length / 16, 'route hints including', indexed.size, 'with 3+ observations')
assert.equal(readdirSync(root + 'times').filter((f) => f.endsWith('.bin')).length, 512)
const calls = new Set<string>(),
  pairs = new Set<string>()
let observations = 0
for (let b = 0; b < 512; b++) {
  const name = 'times/' + b
  let previous = ''
  for (const [call, from, to, deltas] of rows<Timetable[]>(name)) {
    const key = call + '/' + from + to
    check(
      key > previous &&
        bucket(call) === b &&
        validCall.test(call) &&
        asCallsign(call) === call &&
        endpoint(from, to),
      name + ' ' + key,
    )
    previous = key
    const n = deltas.length / 2
    check(Number.isSafeInteger(n) && n > 0, key)
    if (n >= 3) {
      check(indexed.get(key) === n, key)
      indexed.delete(key)
    }
    let elapsed = 0
    for (let i = 0; i < deltas.length; i += 2) {
      const step = deltas[i],
        minutes = deltas[i + 1]
      elapsed += step
      check(
        Number.isSafeInteger(step) &&
          step >= (i ? 1 : 0) &&
          Number.isSafeInteger(minutes) &&
          minutes >= 10 &&
          minutes <= 1250,
        key,
      )
    }
    check(elapsed <= (Date.UTC(2026, 9, 1) - Date.UTC(2024, 0, 1)) / 60000, key)
    calls.add(call)
    pairs.add(from + to)
    observations += n
  }
}
assert.equal(indexed.size, 0)
console.log(
  observations,
  'departures and durations,',
  calls.size,
  'callsigns,',
  pairs.size,
  'ordered airport pairs',
)
