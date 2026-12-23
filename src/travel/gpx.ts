import { names } from '../astro/rules'
import { isEstimate } from '../astro/schedule'
import { clock, localDate, zoneLabel } from '../geo/time'
import { along } from './path'
import { timeline } from './presentation'
import type { Journey, TrackPoint } from './types'

export const safarGPX = 'https://nabil-2.github.io/safar/gpx/1'

const xml = (s: string) =>
  s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const decimal = (n: number, precision: number) => n.toFixed(precision).replace(/\.?0+$/, '')
const point = (p: TrackPoint, label?: string) => {
  // GPX 1.1 uses [-180, 180) longitudes and decimal (no exponents).
  const lon = Number(p.lon.toFixed(8)) === 180 ? -180 : p.lon
  const tag = label ? 'wpt' : 'trkpt'
  return (
    '<' +
    tag +
    ' lat="' +
    decimal(p.lat, 8) +
    '" lon="' +
    decimal(lon, 8) +
    '">' +
    '<ele>' +
    decimal(p.altitude, 3) +
    '</ele><time>' +
    new Date(Math.round(p.t)).toISOString() +
    '</time>' +
    (label || '') +
    '<extensions><safar:ground>' +
    decimal(p.ground, 3) +
    '</safar:ground>' +
    '<safar:horizon>' +
    decimal(p.horizon, 3) +
    '</safar:horizon>' +
    '<safar:gap>' +
    (p.gap ? 1 : 0) +
    '</safar:gap></extensions></' +
    tag +
    '>'
  )
}

/** Keep the actual crossing instant at its coordinates. Display rounding
 * belongs in the waypoint label. Custom extensions preserve the terrain and
 * reference horizon on a round trip through Safar. */
export function journeyGPX(j: Journey) {
  const waypoints = timeline(j.legs, j.events).map((row) => {
    const e = row.event
    const site = e?.point ?? along(j.legs[row.leg].points, row.t)
    const t = e?.display ?? row.t
    const utc = clock(t, 'UTC') + ' UTC'
    const note =
      e?.direction === 'reverse'
        ? 'Reverse crossing · '
        : e?.direction === 'rule-change'
          ? 'Rule change · '
          : ''
    const label = note + (e ? names[e.key] : row.label) + ' · ' + utc
    const details = [
      localDate(t, row.zone) + ' ' + clock(t, row.zone) + ' ' + zoneLabel(t, row.zone),
      e ? row.label : '',
      j.legs[row.leg].source,
      site.gap ? 'interpolated position' : '',
      e && isEstimate(e.basis) ? 'high-latitude estimate' : '',
      e?.conflict ? 'overlapping times' : '',
      e?.skippedOffset ? 'offset skipped' : '',
    ]
      .filter(Boolean)
      .join(' · ')
    const type = !e
      ? 'Travel stop'
      : e.direction !== 'forward'
        ? 'Check crossing'
        : e.key === 'sunrise'
          ? 'Sunrise'
          : 'Prayer start'
    return point(
      site,
      '<name>' + xml(label) + '</name><desc>' + xml(details) + '</desc><type>' + type + '</type>',
    )
  })
  let last = -Infinity
  const segments = j.legs.flatMap((leg) => {
    const rows = []
    for (const p of leg.points) {
      // Adjacent legs share an endpoint, keep UTC strictly increasing.
      const t = Math.round(p.t)
      if (t <= last) continue
      rows.push(point(p))
      last = t
    }
    return rows.length ? ['<trkseg>\n' + rows.join('\n') + '\n</trkseg>'] : []
  })
  const title = '<name>' + xml(j.name) + '</name>'
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Safar" xmlns="http://www.topografix.com/GPX/1/1" xmlns:safar="' +
      safarGPX +
      '">',
    '<metadata>' +
      title +
      '<desc>Safar · Estimated travel plan. Times in waypoint names are rounded. Data © OpenStreetMap contributors, adsb.lol, adsb.aero, MrAirspace · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</desc><link href="https://nabil-2.github.io/safar/"/></metadata>',
    ...waypoints,
    '<trk>' + title,
    ...segments,
    '</trk>',
    '</gpx>',
  ].join('\n')
}
