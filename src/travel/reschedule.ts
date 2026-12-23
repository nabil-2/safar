import { retimedForecast } from './forecast'
import { endOf, retime, startOf, withLayovers } from './path'
import type { Leg } from './types'

/** Change only the selected leg by default. When the user elects to move
 * onward connections too, shift them by the change in arrival time.
 * Durations stay in UTC, including across clock changes and the date line. */
export function reschedule(
  legs: Leg[],
  index: number,
  start: number,
  end: number,
  moveLater = false,
) {
  const route = legs.filter((l) => l.mode !== 'layover')
  const chosen = route[index]
  if (!chosen) throw new Error('Choose a leg to adjust.')
  if (!(end > start)) throw new Error('Arrival must be after departure. Check both local dates.')
  const delay = end - endOf(chosen)
  const updated = route.map((leg, i) => {
    if (i === index && (start !== startOf(leg) || end !== endOf(leg)))
      return retimedForecast(retime(leg, start, end))
    if (i > index && moveLater && delay)
      return retimedForecast(retime(leg, startOf(leg) + delay, endOf(leg) + delay))
    return leg
  })
  withLayovers(updated)
  return updated
}
