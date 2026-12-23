import { convention } from './astro/rules'
import { displayTime, schedule } from './astro/schedule'
import { MIN } from './astro/math'
import { clock } from './geo/time'

const profile = convention()
const site = { lat: 41.01, lon: 28.98, horizon: 0 }
const date = Date.parse('2027-03-20T09:00:00Z')
const maghrib = (altitude: number) =>
  displayTime(schedule({ ...site, altitude }, date, profile), 'maghrib', profile)!
const sea = maghrib(0)
const level = document.getElementById('level') as HTMLInputElement
function update() {
  const height = level.valueAsNumber
  const result = maghrib(height)
  const diff = Math.round((result - sea) / MIN)
  document.getElementById('time')!.textContent = clock(result, 'Europe/Istanbul')
  document.getElementById('change')!.textContent =
    diff === 0
      ? 'Same minute as at sea level'
      : diff + ' minute' + (diff === 1 ? '' : 's') + ' later than at sea level'
  document.getElementById('metres')!.textContent = height.toLocaleString('en-US') + ' m'
  level.setAttribute('aria-valuetext', height.toLocaleString('en-US') + ' metres')
}
level.addEventListener('input', update)
update()
