import { highRules, methods, names, schools } from '../astro/rules'
import { isEstimate } from '../astro/schedule'
import { coordinateText, distanceLabel } from '../geo/geometry'
import { clock, dateLabel, duration, zoneLabel, stepOffset } from '../geo/time'
import { firstTime, lastTime } from '../travel/path'
import { aroundJourney, stopNote } from '../travel/around'
import { timeline, trackDescription, type Row } from '../travel/presentation'
import type { Journey } from '../travel/types'
import type { Prefs } from './local'
import { routeImage } from './routeImage'

const css = `
  *{box-sizing:border-box}
  body{margin:0 auto;width:min(760px,92%);color:#163537;background:#f7f8f5;font:15px/1.5 system-ui,sans-serif}
  header{margin:28px 0 18px}
  header b,h2,a{color:#08685a}
  h1,h2{font-family:Georgia,serif;letter-spacing:-.03em;font-weight:500;line-height:1.15;margin:7px 0}
  h1{font-size:37px}h2{font-size:26px;margin-top:3px}
  p{margin:6px 0}
  small,figcaption,footer{font-size:13px;color:#516c6a}
  section,figure,details{margin:16px 0;padding:20px;border:1px solid #dfe7df;border-radius:17px;background:white}
  figure{overflow:hidden;padding:0}
  figcaption{padding:10px 15px}
  img{width:100%;display:block}
  #explore{scroll-margin:20px;background:#e6f4ee}
  button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;text-align:left;padding:0}
  .entry{width:100%;display:grid;grid-template-columns:125px 155px 1fr;gap:14px;align-items:center;padding:11px 0;border-top:1px solid #dfe7df}
  button.entry:hover{color:#08685a}.entry small{display:block}
  .entry b{font-weight:650;font-size:16px}
  .entry span{overflow-wrap:anywhere}
  .times{font-variant-numeric:tabular-nums}
  .entry.mark{background:#f4f8f6;padding-inline:5px}
  #day{display:grid;grid-template-columns:repeat(6,1fr);margin:14px 0 5px;gap:8px}
  #day div{display:flex;flex-direction:column}
  #at{width:100%;accent-color:#08685a;cursor:pointer}
  #now,#next{color:#08685a;font-weight:650}
  #now{float:right}
  #comparisons table{width:100%;text-align:left;border-spacing:0;font:inherit;font-variant-numeric:tabular-nums}
  #comparisons td,#comparisons th{font-size:14px;padding:8px 4px 8px 0;border-bottom:1px solid #dfe7df}
  #comparisons th{font-weight:650}
  #comparisons small{display:block}
  summary{cursor:pointer;font-weight:620}
  footer{margin-bottom:40px}
  @media(max-width:610px){
   .entry{grid-template-columns:95px 1fr;gap:4px 10px}.entry span:last-child{grid-column:2}
   section,details{padding:15px}#day{grid-template-columns:repeat(3,1fr)}
   h1{font-size:30px}
  }
  @media print{
    body{width:100%;font-size:12px;background:white}
    .entry{break-inside:avoid}
    figure,footer{break-inside:avoid}
    #at,#now,#next,details{display:none}
    #comparisons details[open],details.drive[open]{display:block}
    img{max-height:230px;object-fit:contain}
  }
`
const html = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

export async function travelFile(j: Journey, prefs: Pick<Prefs, 'twelve' | 'feet'>) {
  const [img, res] = await Promise.all([routeImage(j), fetch('./travel-script.js')])
  if (!res.ok) throw new Error('Offline travel script unavailable. Check your offline setup.')
  const script = await res.text()
  if (script.trim().startsWith('<')) throw new Error('Reload Safar to update the travel file.')
  const data = JSON.stringify({ journey: j, twelve: prefs.twelve, feet: prefs.feet }).replaceAll(
    '<',
    '\\u003c',
  )
  const { legs, rules } = j
  const stops = aroundJourney(j)
  const start = firstTime(legs),
    end = lastTime(legs),
    origin = legs[0].from.zone
  const height = (h: number) =>
    Math.round(prefs.feet ? h / 0.3048 : h) + (prefs.feet ? ' ft' : ' m')
  const nearby = stops
    .map(({ name, zone, prayer, label, sunrise }) => {
      const time = (t: number) => clock(t, zone, prefs.twelve) + ' ' + zoneLabel(t, zone)
      const rise = sunrise
        ? 'Sunrise ' + time(sunrise.display) + (isEstimate(sunrise.basis) ? ' *' : '')
        : ''
      return `<div class="entry">
      <span class="times">${prayer ? '<b>' + time(prayer.display) + '</b><small>' + dateLabel(prayer.display, zone, true) + '</small>' : '—'}</span>
      <span><b>${prayer ? names[prayer.key] + (isEstimate(prayer.basis) ? ' *' : '') : '—'}</b><small>${html(name)}</small></span>
      <span>${label}<small>${rise}${prayer?.conflict ? ' Overlapping times.' : ''}${prayer?.skippedOffset ? ' Offset skipped.' : ''}</small></span>
      </div>`
    })
    .join('')
  const entry = (r: Row) => {
    const e = r.event
    const t = e?.display ?? r.t
    const event = e ? names[e.key] + (isEstimate(e.basis) ? ' *' : '') : r.label
    const info = e
      ? coordinateText(e.point) +
        ' · ' +
        height(e.point.altitude) +
        (e.point.gap ? ' · interpolated' : '') +
        (e.skippedOffset ? ' · offset skipped' : '') +
        (e.conflict ? ' · check overlapping times' : '') +
        (e.direction === 'forward' ? '' : ' · ' + e.direction)
      : trackDescription(legs[r.leg])
    return `<button class="entry ${e ? '' : 'mark'}" data-at="${r.t}">
      <span class="times"><b>${clock(t, 'UTC', prefs.twelve)} UTC</b><small>${dateLabel(t, 'UTC', true)}</small></span>
      <span><b>${html(event)}</b><small>${clock(t, r.zone, prefs.twelve)} ${zoneLabel(t, r.zone)}<br>${dateLabel(t, r.zone)}</small></span>
      <span>${html(info)}<small>${duration(r.t - start)} from departure</small></span></button>`
  }
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${html(j.name)} · Safar</title><style>${css}</style></head>
<body>
<header><b>Safar · Offline travel file</b><h1>${html(j.name)}</h1>
<p>${dateLabel(start, origin, true)} · ${duration(end - start)} · ${distanceLabel(legs.reduce((s, l) => s + (l.km ?? 0), 0))}</p></header>
<figure><img alt="Map of this journey" src="${img}"><figcaption>Green stops · Gold prayer and sunrise crossings · Dotted gaps · Natural Earth</figcaption></figure>
<section><h2>Prayer timeline</h2><p>UTC and approximate local times. Select a row to inspect that position.</p>
${timeline(legs, j.events).map(entry).join('')}
<p><small>* High-latitude estimate. Reverse crossings and rule changes need special consideration. Check local guidance.</small></p></section>
<section id="nearby"><h2>Before &amp; after the trip</h2><p>${stopNote(stops.some((s) => s.airport))}</p>
${nearby}</section>
<section id="explore" hidden><h2>Explore the route</h2>
<button id="now">Jump to now</button><label for="at" id="progress"></label><input id="at" type="range" step="1">
<button id="next" hidden></button>
<p id="position"></p><b id="local"></b><p id="height"></p><p id="step"></p><p id="qibla"></p>
<div id="day"></div><small>Local times if you stayed at this point all day. * Estimated time.</small></section>
<div id="comparisons"></div>
${legs
  .filter((l) => l.directions?.length)
  .map(
    (l) => `<details class="drive">
<summary>Driving directions · ${html(trackDescription(l))}</summary>
<p><small>Select a step to see the planned position. Follow current road signs. OSRM · © OpenStreetMap contributors</small></p>
${l
  .directions!.map(
    (step, i) => `<button class="entry" data-at="${step.t}">
<span>${i + 1} · ${distanceLabel(step.km)}</span>
<span>${clock(step.t, 'UTC', prefs.twelve)} UTC<small>${stepOffset(step.t - start)}</small></span>
<span>${html(step.instruction)}</span></button>`,
  )
  .join('')}
</details>`,
  )
  .join('')}
<details><summary>All solar and prayer crossings</summary>${timeline(legs, j.events, true).map(entry).join('')}</details>
<section><h2>Itinerary</h2>
${legs.map((l) => `<p><b>${html(trackDescription(l))}</b> · ${l.source}</p><small>${html((l.notes || []).join(' '))} ${l.evidence ? 'Track ' + html(l.evidence.callsign) + ' from ' + html(l.evidence.date) + ' · ' + l.evidence.n + ' observations.' : ''}</small>`).join('')}
</section>
<footer><p>${html(methods[rules.method].name)} · ${schools[rules.school]} · ${rules.shadow === 1 ? 'One shadow' : 'Two shadows'} · ${highRules[rules.high]}. ${rules.dip ? 'Height adjustment enabled.' : 'Height adjustment disabled.'}</p>
<p>Plans use estimated positions and times. The travel file works offline. Open it in a browser with JavaScript to calculate times between stops. Keep your file private.</p>
<p><a href="https://nabil-2.github.io/safar/">Safar</a> · <a href="https://github.com/nabil-2/safar/blob/main/docs/data.md">Data sources</a> · Flight data from adsb.lol, adsb.aero and MrAirspace · © OpenStreetMap contributors · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</p></footer>
<script id="data" type="application/json">${data}</script>
<script>${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
}
