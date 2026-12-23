import { memo, useEffect, useState } from 'react'
import { highRules, methods, names, schools } from '../astro/rules'
import { isEstimate } from '../astro/schedule'
import { coordinateText, qibla } from '../geo/geometry'
import { clock, dateLabel, duration, stepOffset, zoneLabel } from '../geo/time'
import type { Prefs } from '../storage/local'
import { routeImage } from '../storage/routeImage'
import { aroundJourney, stopNote } from '../travel/around'
import { firstTime, lastTime } from '../travel/path'
import {
  timeline,
  trackDescription,
  eventZone,
  modeChoices,
  type ClockMode,
} from '../travel/presentation'
import type { Journey } from '../travel/types'
import { Logo, km, markHeight } from './common'
import './print.css'

interface Options {
  journey: Journey
  prefs: Prefs
  mode: ClockMode
  full: boolean
  directions: boolean
}

/** Use the entire itinerary for a paper copy. The on-screen street map
 * may be panned far away, zoomed in, dark or still waiting for a tile. */
export const PrintJourney = memo(function PrintJourney({
  journey,
  prefs,
  mode,
  full,
  directions,
}: Options) {
  const { legs, events, rules } = journey
  const { twelve, feet } = prefs
  const [preview, setPreview] = useState<{ journey: Journey; src: string }>()
  useEffect(() => {
    let active = true
    void routeImage(journey)
      .then((src) => {
        if (active) setPreview({ journey, src })
      })
      .catch(() => {
        /* The schedule remains printable even if map setup failed. */
      })
    return () => {
      active = false
    }
  }, [journey])
  const start = firstTime(legs)
  const rows = timeline(legs, events, full)
  const stops = aroundJourney(journey)
  const approximate = legs.some((l) => l.source === 'airports' || l.source === 'forecast')
  const timeCell = (time: number, zone: string) => (
    <td>
      <b>{clock(time, zone, twelve)}</b> <span>{zoneLabel(time, zone)}</span>
      <small>{dateLabel(time, zone)}</small>
    </td>
  )
  const clockTitle =
    mode === 'local' || mode === 'utc'
      ? modeChoices[mode]
      : modeChoices[mode] + ' · ' + eventZone(legs, mode, 'UTC').replaceAll('_', ' ')
  return (
    <article className={rows.length > 11 ? 'print-itinerary compact-print' : 'print-itinerary'}>
      <div className="print-heading">
        <div>
          <h2>{journey.name}</h2>
          <p>
            {dateLabel(start, legs[0].from.zone, true)} · {duration(lastTime(legs) - start)} ·{' '}
            {km(legs.reduce((s, l) => s + (l.km ?? 0), 0))}
            {approximate ? ' · Flight estimate' : ''}
          </p>
        </div>
        <Logo />
      </div>
      {preview?.journey === journey && (
        <figure>
          <img
            src={preview.src}
            width={1400}
            height={500}
            alt="Full route with stops and prayer crossings"
          />
          <figcaption>
            Green stops · Gold prayer and sunrise crossings · Dashed sections fill gaps · Natural
            Earth
          </figcaption>
        </figure>
      )}
      <h3>{full ? 'All solar and prayer crossings' : 'Prayer timeline'}</h3>
      <table>
        <thead>
          <tr>
            <th>Event</th>
            <th>{clockTitle}</th>
            <th>{mode === 'local' ? 'UTC' : 'Local time'}</th>
            <th>Position and altitude</th>
            <th>Qibla</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const e = r.event
            const t = e?.display ?? r.t
            const l = legs[r.leg]
            const point = e?.point ?? (r.end ? l.to : l.from)
            const bearing = qibla(point).degrees
            const flags = e
              ? [
                  e.direction === 'reverse'
                    ? 'Reverse crossing'
                    : e.direction === 'rule-change'
                      ? 'Rule change'
                      : '',
                  e.skippedOffset ? 'Offset skipped' : '',
                  e.conflict ? 'Overlap' : '',
                  isEstimate(e.basis) ? 'Estimated' : '',
                ].filter(Boolean)
              : []
            const wait = r.end && legs[r.leg + 1]?.mode === 'layover' ? legs[r.leg + 1] : undefined
            return (
              <tr key={i}>
                <td>
                  <b>{e ? names[e.key] : r.label}</b>
                  <small>
                    {stepOffset(r.t - start)}
                    {flags.length ? ' · ' + flags.join(' · ') : ''}
                  </small>
                </td>
                {timeCell(t, eventZone(legs, mode, r.zone))}
                {timeCell(t, mode === 'local' ? 'UTC' : r.zone)}
                <td>
                  {e ? coordinateText(e.point, 2) : trackDescription(l)}
                  <small>
                    {e
                      ? markHeight(e.point.altitude, feet) + (e.point.gap ? ' · interpolated' : '')
                      : wait
                        ? duration(lastTime([wait]) - r.t) + ' layover'
                        : coordinateText(point, 2)}
                  </small>
                </td>
                <td>{bearing == null ? '—' : (Math.round(bearing) % 360) + '°'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="print-stops">
        {stops.map(({ when, name, zone, prayer, label, sunrise }) => {
          const whenAt = (t: number) =>
            dateLabel(t, zone) + ' · ' + clock(t, zone, twelve) + ' ' + zoneLabel(t, zone)
          return (
            <div key={when}>
              <b>
                {name} · {prayer ? names[prayer.key] + ' · ' + label : label}
              </b>
              <small>
                {prayer && whenAt(prayer.display)}
                {prayer && isEstimate(prayer.basis) ? ' · Estimated' : ''}
                {prayer?.conflict ? ' · Overlap' : ''}
                {prayer?.skippedOffset ? ' · Offset skipped' : ''}
              </small>
              {sunrise && (
                <small>
                  Sunrise · {whenAt(sunrise.display)}
                  {isEstimate(sunrise.basis) ? ' · Estimated' : ''}
                </small>
              )}
            </div>
          )
        })}
      </div>
      <div className="print-fine">
        <b>
          {methods[rules.method].name} · {schools[rules.school]} ·{' '}
          {rules.shadow === 1 ? 'One shadow' : 'Two shadows'} · {highRules[rules.high]}
          {rules.dip ? '' : ' · Height correction off'}
        </b>
        <p>
          {stopNote(stops.some((s) => s.airport))} Qibla clockwise from true north. Altitudes above
          sea level. Positions, heights, local zones and times are estimates. Check your itinerary
          and local guidance.
        </p>
        <p>
          nabil-2.github.io/safar ·{' '}
          {legs.some((l) => l.mode === 'flight') ? 'adsb.lol · adsb.aero · MrAirspace · ' : ''}©
          OpenStreetMap contributors · ODbL 1.0 · GeoNames · NOAA
        </p>
      </div>
      {directions &&
        legs.map((leg, i) =>
          leg.directions?.length ? (
            <div className="print-drive" key={i}>
              <h3>Driving directions · {trackDescription(leg)}</h3>
              <p>
                Planned times. Check road signs and current conditions. OSRM · © OpenStreetMap
                contributors
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Step</th>
                    <th>UTC</th>
                    <th>Direction</th>
                    <th>Distance</th>
                  </tr>
                </thead>
                <tbody>
                  {leg.directions.map((d, k) => (
                    <tr key={k}>
                      <td>{k + 1}</td>
                      <td>
                        {clock(d.t, 'UTC', twelve)}
                        <small>{dateLabel(d.t, 'UTC')}</small>
                      </td>
                      <td>{d.instruction}</td>
                      <td>{km(d.km)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null,
        )}
    </article>
  )
})
