import { crossingTimes } from './events'
import type { Leg } from './types'
import type { Rules } from '../astro/rules'

self.onmessage = (event: MessageEvent<{ legs: Leg[]; rules: Rules }>) => {
  const { legs, rules } = event.data
  try {
    self.postMessage({ events: crossingTimes(legs, rules) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not calculate this trip.' })
  }
}
