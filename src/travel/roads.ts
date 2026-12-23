import { lerp, SECOND, type Coordinate } from '../astro/math'
import { distance, validPoint } from '../geo/geometry'
import {
  detailedTerrain,
  elevation,
  horizon,
  loadTerrain,
  terrainReady,
  timeout,
} from '../geo/terrain'
import { checked } from './path'
import type { Leg, Maneuver, Place, TrackPoint } from './types'

interface Step {
  maneuver: { type: string; modifier?: string; exit?: number; location?: [number, number] }
  name: string
  ref?: string
  exits?: string
  destinations?: string
  mode?: string
  duration: number
  distance: number
}
interface RoadSection {
  steps: Step[]
  annotation: { duration: number[]; distance: number[] }
  summary: string
}
export interface Road {
  distance: number
  duration: number
  geometry: { coordinates: [number, number][] }
  legs: RoadSection[]
}

export function instruction(step: Step) {
  const { type, modifier = '', exit } = step.maneuver
  if (type === 'arrive') return 'Arrive at stop'
  const road = [...new Set([step.name, step.ref].filter(Boolean))].join(' · ')
  const onto = road ? ' onto ' + road : ''
  const side = modifier.endsWith('left') ? 'left' : modifier.endsWith('right') ? 'right' : ''
  const move =
    modifier === 'uturn'
      ? 'Make a U-turn'
      : modifier.startsWith('slight')
        ? 'Bear ' + side
        : modifier.startsWith('sharp')
          ? 'Turn sharply ' + side
          : side
            ? 'Turn ' + side
            : modifier === 'straight'
              ? 'Continue straight'
              : 'Continue'
  const toward = step.destinations ? ' toward ' + step.destinations.split(';')[0] : ''
  if (step.mode === 'ferry') return 'Take the ferry' + (road ? ' · ' + road : '') + toward
  switch (type) {
    case 'depart':
      return 'Depart' + onto
    case 'new name':
      return 'Continue' + onto
    case 'end of road':
      return move + ' at the end of the road' + onto
    case 'fork':
      return (side ? 'Keep ' + side : 'Continue straight') + ' at the fork' + onto + toward
    case 'merge':
      return 'Merge' + (side ? ' ' + side : '') + onto + toward
    case 'on ramp':
      return 'Take the ramp' + (side ? ' on the ' + side : '') + onto + toward
    case 'off ramp':
      return (
        'Take ' +
        (step.exits ? 'exit ' + step.exits : 'the exit') +
        (side ? ' on the ' + side : '') +
        onto +
        toward
      )
    case 'rotary':
    case 'roundabout':
      return exit ? 'Take exit ' + exit + ' at the roundabout' + onto : 'Enter the roundabout'
    case 'exit rotary':
    case 'exit roundabout':
      return 'Leave the roundabout' + onto
    case 'roundabout turn':
      return move + ' at the roundabout' + onto
    default:
      return move + onto + toward
  }
}

let lastRequest = 0
export async function roadChoices(stops: Place[], signal?: AbortSignal): Promise<Road[]> {
  if (stops.length < 2 || !stops.every(validPoint))
    throw new Error('Choose a start and destination.')
  const pairs = stops.map((p) => p.lon.toFixed(6) + ',' + p.lat.toFixed(6)).join(';')
  const url =
    'https://routing.openstreetmap.de/routed-car/route/v1/driving/' +
    pairs +
    '?overview=full&steps=true&annotations=duration,distance&geometries=geojson&alternatives=true'
  if (Date.now() - lastRequest < 1050) throw new Error('Please wait a second before routing again.')
  lastRequest = Date.now()
  const response = await fetch(url, { signal: timeout(25000, signal) })
  if (!response.ok)
    throw new Error('Road service unavailable. Try changing stops or import a track.')
  const result = (await response.json()) as {
    code: string
    routes?: Road[]
    waypoints?: { distance: number }[]
  }
  if (!result.routes?.length || result.code !== 'Ok')
    throw new Error('No drivable route was found. Adjust your stops or import a track.')
  if (result.waypoints?.some((w) => w.distance > 5000))
    throw new Error('A stop is over 5 km from a drivable road. Move the pin closer to a road.')
  return result.routes.filter((x) => x.duration > 0 && x.distance > 0)
}

export function roadName(road: Road) {
  return (
    road.legs
      .map((l) => l.summary)
      .filter(Boolean)
      .join(' · ') || 'Road route'
  )
}

export function geometry(road: Road) {
  return road.geometry.coordinates.map(([lon, lat]) => ({ lon, lat }))
}

/** OSRM's per-edge durations preserve variable speeds on the full geometry.
 * If a server omits annotations, distribute time using measured distance. */
export function roadLeg(
  road: Road,
  stops: Place[],
  start: number,
  arrival: number | null,
  eye: number,
  mode: 'road' | 'bus',
  read: (p: Coordinate) => number = elevation,
  terrainNote = 'Using the offline elevation grid.',
): Leg {
  const span = arrival == null ? road.duration * SECOND : arrival - start
  if (!Number.isFinite(span) || span <= 0) throw new Error('Arrival must be after departure.')
  const coords = geometry(road)
  if (coords.length < 2 || !coords.every(validPoint))
    throw new Error('Route has no valid geometry.')
  const durations = road.legs.flatMap((l) => l.annotation?.duration || [])
  const useTimes = durations.length === coords.length - 1 && durations.every((n) => n >= 0)
  const weights = coords
    .slice(1)
    .map((p, i) => Math.max(0.001, useTimes ? durations[i] : distance(coords[i], p)))
  const total = weights.reduce((x, y) => x + y, 0)
  const path: TrackPoint[] = []
  let cumulative = 0,
    previous = 0
  for (let i = 0; i < coords.length; i++) {
    const p = coords[i],
      t = lerp(start, start + span, cumulative / total)
    const ground = read(p),
      altitude = ground + eye
    if (i === 0 || t > path.at(-1)!.t) {
      const here = { ...p, t, ground, altitude, horizon: ground }
      path.push(here)
      const prev = path[previous]
      if (
        i === 0 ||
        i === coords.length - 1 ||
        distance(p, prev) > 0.5 ||
        Math.abs(ground - prev.ground) > 35 ||
        t - prev.t > 60000
      ) {
        here.horizon = horizon(p, altitude, ground, read)
        for (let j = previous + 1; j < path.length - 1; j++) {
          const q = path[j]
          q.horizon = Math.min(
            q.ground,
            lerp(prev.horizon, here.horizon, (q.t - prev.t) / (t - prev.t)),
          )
        }
        previous = path.length - 1
      }
    }
    cumulative += weights[i] || 0
  }
  path[path.length - 1].t = start + span
  let elapsed = 0
  let cursor = 0
  const directions: Maneuver[] = []
  for (const segment of road.legs) {
    for (const step of segment.steps) {
      // Step durations include junction costs that can differ from edge
      // annotations. Pin each turn to the actual route vertex when supplied.
      // Move forward through the path so revisits select the correct turn.
      const location = step.maneuver.location
      let t = Math.min(start + span, start + (span * elapsed) / road.duration)
      if (location) {
        const [lon, lat] = location
        let pos = cursor
        while (
          pos < path.length &&
          (Math.abs(path[pos].lat - lat) > 1e-6 || Math.abs(path[pos].lon - lon) > 1e-6)
        )
          pos++
        if (pos < path.length) {
          t = path[pos].t
          cursor = pos + (step.distance > 0 ? 1 : 0)
        }
      }
      directions.push({
        instruction: instruction(step),
        t: Math.max(t, directions.at(-1)?.t ?? start),
        km: step.distance / 1000,
      })
      elapsed += step.duration
    }
  }
  const notes = [terrainNote]
  if (mode === 'bus')
    notes.push('Driving route with estimated bus timing. Add stops to follow your actual bus.')
  if (!useTimes) notes.push('No per-road speed data. Travel time is spread by distance.')
  return checked({
    mode,
    source: 'osrm',
    from: stops[0],
    to: stops.at(-1)!,
    label: roadName(road),
    points: path,
    km: road.distance / 1000,
    directions,
    notes,
  })
}

export async function routeTerrain(points: Coordinate[], detailed: boolean, signal?: AbortSignal) {
  await loadTerrain().catch(() => undefined)
  if (!detailed)
    return {
      read: elevation,
      note: terrainReady()
        ? 'Using the coarse offline elevation grid.'
        : 'Terrain was unavailable. Ground estimates use sea level.',
    }
  const tiles = await detailedTerrain(points, signal)
  const note = tiles.count
    ? tiles.complete
      ? 'Terrain sampled along the route.'
      : 'Some terrain tiles were unavailable. Gaps use the offline grid.'
    : terrainReady()
      ? 'Detailed terrain unavailable. Using the coarse offline elevation grid.'
      : 'Terrain unavailable. Ground estimates use sea level.'
  return { read: tiles.read, note }
}

/** BRouter's rail profile follows mapped tracks, independent of published
 * services. Its speed model is unsuitable for a railway timetable. */
export async function railRoute(stops: Place[], signal?: AbortSignal): Promise<Road> {
  if (stops.length < 2 || !stops.every(validPoint))
    throw new Error('Choose a start and destination.')
  const pairs = stops.map((p) => p.lon.toFixed(6) + ',' + p.lat.toFixed(6)).join('|')
  const url =
    'https://brouter.de/brouter?' +
    new URLSearchParams({ lonlats: pairs, profile: 'rail', alternativeidx: '0', format: 'geojson' })
  const result = await fetch(url, { signal: timeout(55000, signal) })
  if (!result.ok)
    throw new Error(
      'Rail route unavailable. Pin the stations more precisely or use straight segments.',
    )
  const data = (await result.json()) as {
    features?: {
      geometry: { coordinates: [number, number][] }
      properties: { 'track-length': string }
    }[]
  }
  const track = data.features?.[0]
  if (!track?.geometry.coordinates?.length)
    throw new Error('No mapped rail path. Try stations or straight segments.')
  const length = Number(track.properties['track-length'])
  if (!Number.isFinite(length) || length <= 0) throw new Error('Choose distinct rail stations.')
  const road: Road = {
    distance: length,
    duration: Math.round((length / 135) * 3.6),
    geometry: track.geometry,
    legs: [],
  }
  const coords = geometry(road)
  if (distance(coords[0], stops[0]) > 5 || distance(coords.at(-1)!, stops.at(-1)!) > 5)
    throw new Error('One of these pins is far from a rail track. Choose stations.')
  return road
}
export function railLeg(
  road: Road,
  stops: Place[],
  start: number,
  end: number,
  height: number,
  read: (p: Coordinate) => number,
  note: string,
): Leg {
  const path = roadLeg(road, stops, start, end, height, 'road', read, note)
  return {
    ...path,
    mode: 'rail',
    source: 'railway',
    label: 'Railway',
    directions: undefined,
    notes: [
      'Estimated path on mapped tracks from BRouter. Time is spread by distance. Add separate legs for scheduled stops.',
      note,
    ],
  }
}
