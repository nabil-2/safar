import type { Journey } from '../travel/types'
import { names, mainKeys } from '../astro/rules'
import { displayTime, isEstimate, schedule } from '../astro/schedule'
import { firstTime, lastTime, where } from '../travel/path'
import {
  atZone,
  localNoon,
  trackDescription,
  nextCrossing,
  plannedStep,
} from '../travel/presentation'
import { clock, dateLabel, duration, zoneLabel, dayDifference, localDate } from '../geo/time'
import { coordinateText, qibla, headingLabel } from '../geo/geometry'
import { clamp } from '../astro/math'
import { relativeQibla, travelCourse } from '../travel/course'
import { comparisonPaths, comparisonDisplay, pathCrossings } from '../travel/comparison'

const byId = (id: string) => document.getElementById(id)!
const data = JSON.parse(byId('data').textContent!) as {
  journey: Journey
  twelve: boolean
  feet: boolean
}
const j = data.journey
const start = firstTime(j.legs),
  end = lastTime(j.legs)
const m = (n: number) =>
  Math.round(data.feet ? n / 0.3048 : n).toLocaleString('en-US') + (data.feet ? ' ft' : ' m')
const range = byId('at') as HTMLInputElement
function change(t: number) {
  range.value = String(t)
  const { leg, point } = where(j.legs, t)
  const zone = atZone(point, leg)
  const times = schedule(point, localNoon(point, zone), j.rules)
  const bearing = qibla(point).degrees
  const relative = relativeQibla(bearing, travelCourse(leg, t))
  byId('progress').textContent = duration(t - start) + ' of ' + duration(end - start)
  const next = nextCrossing(j.events, t)
  const jump = byId('next')
  jump.hidden = !next
  jump.textContent = next?.text || ''
  jump.onclick = next ? () => change(next.event.t) : null
  byId('position').textContent = trackDescription(leg) + ' · ' + coordinateText(point, 4)
  const step = plannedStep(leg, t)
  byId('step').textContent = step ? step.label + ' · ' + step.current.instruction : ''
  byId('local').textContent =
    dateLabel(t, zone, true) +
    ' · ' +
    clock(t, zone, data.twelve) +
    ' ' +
    zoneLabel(t, zone) +
    ' · ' +
    clock(t, 'UTC', data.twelve) +
    ' UTC'
  byId('height').textContent =
    m(point.altitude) +
    ' above sea level · ' +
    m(point.altitude - point.ground) +
    ' above ground' +
    (point.gap ? ' · interpolated' : '')
  byId('qibla').textContent =
    bearing == null
      ? 'Qibla undefined'
      : 'Qibla ' +
        (Math.round(bearing) % 360) +
        '° ' +
        headingLabel(bearing) +
        ' from true north' +
        (relative ? ' · Planned course · ' + relative : '')
  const table = byId('day')
  table.replaceChildren()
  for (const key of mainKeys) {
    const row = document.createElement('div')
    const label = document.createElement('span')
    const time = document.createElement('b')
    label.textContent = names[key]
    const instant = displayTime(times, key, j.rules)
    const diff = instant == null ? 0 : dayDifference(localDate(t, zone), localDate(instant, zone))
    time.textContent =
      clock(instant, zone, data.twelve) +
      (diff ? (diff > 0 ? ' +' : ' ') + diff + 'd' : '') +
      (isEstimate(times[key].basis) ? ' *' : '') +
      (times[key].skippedOffset ? ' · offset skipped' : '') +
      (times[key].conflict ? ' · overlap' : '')
    row.append(label, time)
    table.append(row)
  }
}
range.min = String(start)
range.max = String(end)
range.oninput = () => change(range.valueAsNumber)
byId('now').onclick = () => change(clamp(Date.now(), start, end))
for (const row of document.querySelectorAll<HTMLElement>('[data-at]')) {
  row.onclick = () => {
    change(+row.dataset.at!)
    byId('explore').scrollIntoView()
  }
}
change(Date.now() > start && Date.now() < end ? Date.now() : start)
byId('explore').hidden = false
byId('now').hidden = Date.now() < start || Date.now() > end

// Independently usable on file://. Yield between solves so the traveller
// can still close the section or inspect the original schedule.
function node<K extends keyof HTMLElementTagNameMap>(tag: K, value = '') {
  const element = document.createElement(tag)
  element.textContent = value
  return element
}
for (const leg of j.legs) {
  if (!leg.alternatives?.length) continue
  const details = node('details')
  const status = node('p')
  status.setAttribute('role', 'status')
  details.append(node('summary', 'Compare flight paths · ' + trackDescription(leg)), status)
  byId('comparisons').append(details)
  let running = false
  details.ontoggle = async () => {
    if (!details.open || running) return
    running = true
    try {
      const sample = comparisonPaths(leg)
      const results = []
      for (const { leg: path } of sample) {
        status.textContent =
          'Calculating times · ' + results.length + ' of ' + sample.length + ' paths'
        await new Promise((resolve) => setTimeout(resolve, 35))
        if (!details.open) {
          running = false
          return
        }
        results.push(pathCrossings(path, j.rules))
      }
      const { header, rows, note } = comparisonDisplay(leg, results, data.twelve)
      status.textContent = header
      details.append(
        node(
          'small',
          'Same departure and arrival times on ' +
            sample.length +
            ' historical paths. Flight dates · ' +
            sample.map((p) => p.date).join(', '),
        ),
      )
      if (rows.length) {
        const table = node('table')
        const head = table.createTHead().insertRow()
        head.append(node('th', 'Event'), node('th', 'Plan'), node('th', 'Range across paths'))
        const body = table.createTBody()
        for (const row of rows) {
          const tr = body.insertRow()
          const value = node('td', row.range)
          value.append(node('small', row.sample))
          tr.append(node('th', row.label), node('td', row.value), value)
        }
        details.append(table)
      } else details.append(node('p', 'No forward prayer start or sunrise on these paths.'))
      details.append(node('small', note))
    } catch {
      status.textContent =
        'Unable to compare these paths. The original timeline is still available.'
    }
  }
}
