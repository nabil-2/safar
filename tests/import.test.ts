import test from 'node:test'
import assert from 'node:assert/strict'
import { MIN } from '../src/astro/math'
import { parseTrack, trackLeg } from '../src/travel/import'
import { roadLeg, instruction, type Road } from '../src/travel/roads'
import { distanceLabel } from '../src/geo/geometry'
import { stepOffset } from '../src/geo/time'
import { endOf } from '../src/travel/path'

test('CSV timestamps and flight heights retain units and bracket gaps', () => {
  const text =
    'lat,lon,altitude_ft,time\n51,8,1000,2026-03-20T00:00:00Z\n51.5,9,,\n52,10,3000,2026-03-20T01:00:00+00:00'
  const route = trackLeg(parseTrack(text), 'track')
  assert.equal(route.points[0].altitude, 304.8)
  assert.ok(Math.abs(route.points[1].altitude - 609.6) < 4)
  assert.ok(route.points[1].gap)
  assert.equal(endOf(route), Date.parse('2026-03-20T01:00Z'))
  assert.throws(() => parseTrack('lat,lon\n12,2\n94,3'))
  assert.throws(() => parseTrack('lat,lon,time\n12,2,2026-03-01T10:00\n13,3,2026-03-01T11:00'))
})

test('Unscheduled GeoJSON track accepts an explicit time range', () => {
  const raw = parseTrack('{"type":"LineString","coordinates":[[1,2,300],[3,4,500]]}')
  assert.throws(() => trackLeg(raw, 'File'))
  assert.equal(trackLeg(raw, 'File', 10000, 30000).points[1].lat, 4)
})

test('Road planning uses per-edge travel times and the selected height above terrain', () => {
  const from = { lat: 52, lon: 13, zone: 'Europe/Berlin', name: 'A', ground: 18 }
  const to = { ...from, lon: 13.1 }
  const route: Road = {
    duration: 600,
    distance: 7000,
    geometry: {
      coordinates: [
        [13, 52],
        [13.05, 52],
        [13.1, 52],
      ],
    },
    legs: [
      {
        summary: 'A',
        annotation: { duration: [450, 150], distance: [3500, 3500] },
        steps: [
          { name: 'Road', maneuver: { type: 'depart' }, duration: 450, distance: 3500 },
          {
            name: 'Exit',
            maneuver: { type: 'turn', modifier: 'left' },
            duration: 150,
            distance: 3500,
          },
        ],
      },
    ],
  }
  const leg = roadLeg(
    route,
    [from, to],
    0,
    null,
    3,
    'bus',
    (p) => 100 + Math.round(100 * (p.lon - 13)),
  )
  assert.equal(leg.points[1].t, 450000)
  assert.equal(leg.points[1].altitude, 108)
  assert.equal(leg.directions?.[1].t, 450000)
  const slow = roadLeg(route, [from, to], 0, 20 * MIN, 1.3, 'road')
  assert.equal(slow.points[1].t, 15 * MIN)
  route.legs[0].steps[0].duration = 445
  route.legs[0].steps[1].maneuver.location = [13.05, 52]
  const withJunctionCost = roadLeg(route, [from, to], 0, 20 * MIN, 1.3, 'road')
  assert.equal(withJunctionCost.directions![1].t, withJunctionCost.points[1].t)
})

test('Preview road steps name short distances, junctions and exits', () => {
  const base = { name: 'A 24', distance: 100, duration: 5 }
  assert.equal(
    instruction({ ...base, maneuver: { type: 'fork', modifier: 'slight left' } }),
    'Keep left at the fork onto A 24',
  )
  assert.equal(
    instruction({ ...base, maneuver: { type: 'turn', modifier: 'straight' } }),
    'Continue straight onto A 24',
  )
  assert.equal(
    instruction({ ...base, maneuver: { type: 'roundabout', exit: 3 } }),
    'Take exit 3 at the roundabout onto A 24',
  )
  assert.equal(
    instruction({
      ...base,
      maneuver: { type: 'off ramp', modifier: 'slight right' },
      exits: '13',
      destinations: 'Hamburg',
    }),
    'Take exit 13 on the right onto A 24 toward Hamburg',
  )
  assert.equal(distanceLabel(0.019), '19 m')
  assert.equal(stepOffset(9900), '10s from departure')
})
