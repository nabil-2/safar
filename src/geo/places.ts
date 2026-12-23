import type { Coordinate } from '../astro/math'
import type { Place } from '../travel/types'
import { coordinateText, distance, validPoint } from './geometry'
import { elevation, terrainReady, timeout } from './terrain'
import { validZone, zoneAt } from './time'

type AirRow = [
  string,
  string,
  string,
  string,
  string,
  number,
  number,
  number | null,
  string,
  boolean,
]
type CityRow = [string, string, string, number, number, number, string]
const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export const berlin: Place = {
  lat: 52.52,
  lon: 13.405,
  zone: 'Europe/Berlin',
  ground: 34,
  name: 'Berlin',
  region: 'DE',
  elevationSource: 'city',
}
const labels = new Intl.DisplayNames(['en'], { type: 'region' })
export function country(code?: string) {
  if (!code || !/^[A-Z]{2}$/.test(code)) return code || ''
  return labels.of(code) || code
}

const countryKeys = new Map<string, string>()
function region(code: string) {
  let v = countryKeys.get(code)
  if (v == null) {
    v = normal(code + ' ' + country(code))
    countryKeys.set(code, v)
  }
  return v
}
interface Entry {
  text: string
  name: string
  item: Place
  airport: boolean
}

export function asPlace(p: Coordinate, label?: string): Place {
  return {
    ...p,
    name: label || coordinateText(p),
    zone: zoneAt(p),
    ground: elevation(p),
    elevationSource: terrainReady() ? 'coarse' : 'unknown',
  }
}

export function parseCoordinates(input: string): Place | null {
  const match = input
    .trim()
    .match(
      /^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS]?)\s*(?:[,;]|\s)\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([WE]?)$/i,
    )
  if (!match) return null
  const p = {
    lat: +match[1] * (match[2].toUpperCase() === 'S' ? -1 : 1),
    lon: +match[3] * (match[4].toUpperCase() === 'W' ? -1 : 1),
  }
  if (!validPoint(p)) return null
  return asPlace(p)
}

export function directory(air: AirRow[], cities: CityRow[] = []) {
  const codes = new Map<string, Place>()
  const entries: Entry[] = []
  const townList: Place[] = []
  for (const [code, icao, name, city, regionCode, lat, lon, height, zone] of air) {
    const place: Place = {
      name,
      code: code || undefined,
      icao,
      region: regionCode,
      lat,
      lon,
      ground: height ?? 0,
      zone,
      elevationSource: height == null ? 'unknown' : 'airport',
    }
    if (code && !codes.has(code)) codes.set(code, place)
    if (icao && !codes.has(icao)) codes.set(icao, place)
    entries.push({
      name: normal(city + ' ' + name),
      text: normal([code, icao, name, city, region(regionCode)].join(' ')),
      item: place,
      airport: true,
    })
  }
  for (const [name, alias, cc, lat, lon, ground, zone] of cities) {
    const item: Place = { name, region: cc, lat, lon, ground, zone, elevationSource: 'city' }
    entries.push({
      name: normal(name),
      text: normal([name, alias, region(cc)].join(' ')),
      item,
      airport: false,
    })
    townList.push(item)
  }
  const normalized = (p: Place): Place => ({
    ...p,
    zone: validZone(p.zone) ? p.zone : zoneAt(p),
    ...(p.elevationSource === 'unknown' && terrainReady()
      ? { ground: elevation(p), elevationSource: 'coarse' }
      : {}),
  })
  function airport(code: string | undefined | null) {
    const p = codes.get((code || '').trim().toUpperCase())
    return p ? normalized(p) : null
  }
  function search(query: string, airOnly = false, limit = 9) {
    const coords = parseCoordinates(query)
    if (coords) return [coords]
    const q = normal(query)
    if (!q) return []
    const aliases: Record<string, string> = {
      makkah: 'mecca',
      madinah: 'medina',
      munich: 'munchen',
      cologne: 'koln',
      vienna: 'wien',
    }
    const tokens = q.split(' ')
    const matches: { score: number; place: Place }[] = []
    for (const entry of entries) {
      if (airOnly && !entry.airport) continue
      const { item, text, name } = entry
      const isCode = item.code === q.toUpperCase() || item.icao === q.toUpperCase()
      const alias = name === aliases[q]
      if (!alias && !isCode && !tokens.every((t) => text.includes(t))) continue
      const score = isCode
        ? 0
        : name === q || alias
          ? 1
          : name.startsWith(q)
            ? 2
            : text.startsWith(q)
              ? 3
              : name.includes(' ' + q)
                ? 4
                : name.includes(q)
                  ? 5
                  : 6
      matches.push({ score: score + (entry.airport && !airOnly ? 0.5 : 0), place: item })
    }
    return matches
      .sort((a, b) => a.score - b.score)
      .slice(0, limit)
      .map((m) => normalized(m.place))
  }
  function nearestAirport(p: Coordinate, limit = 12) {
    let best: Place | null = null
    for (const e of entries) {
      if (!e.airport || Math.abs(e.item.lat - p.lat) > limit / 110) continue
      const d = distance(e.item, p)
      if (d < limit) {
        best = e.item
        limit = d
      }
    }
    return best ? normalized(best) : null
  }
  return { airport, nearestAirport, search, cities: townList }
}

export type Directory = ReturnType<typeof directory>
let catalog: Promise<Directory> | undefined
export function getDirectory() {
  if (!catalog) {
    catalog = Promise.all(
      ['airports', 'cities'].map(async (name) => {
        const r = await fetch('./data/' + name + '.json')
        if (!r.ok) throw new Error('Place data unavailable. Try coordinates.')
        return r.json()
      }),
    )
      .then(([air, cities]) => directory(air, cities))
      .catch((e) => {
        catalog = undefined
        throw e
      })
  }
  return catalog
}

interface PhotonResult {
  geometry: { coordinates: [number, number] }
  properties: {
    name?: string
    street?: string
    housenumber?: string
    city?: string
    countrycode?: string
    state?: string
  }
}

export async function searchStreet(query: string, signal?: AbortSignal): Promise<Place[]> {
  const url = new URL('https://photon.komoot.io/api/')
  url.search = new URLSearchParams({ q: query, limit: '7', lang: 'en' }).toString()
  const res = await fetch(url, { signal: timeout(12000, signal) })
  if (!res.ok) throw new Error('Address search is unavailable. Try a map pin or coordinates.')
  const { features } = (await res.json()) as { features: PhotonResult[] }
  return features.flatMap((f) => {
    const [lon, lat] = f.geometry.coordinates
    if (!validPoint({ lon, lat })) return []
    const p = f.properties
    const address = [p.housenumber, p.street].filter(Boolean).join(' ')
    const name = [...new Set([p.name, address, p.city || p.state].filter(Boolean))].join(', ')
    return [{ ...asPlace({ lon, lat }, name), region: p.countrycode?.toUpperCase() }]
  })
}
