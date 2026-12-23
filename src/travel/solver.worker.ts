import { crossingTimes } from './events'
import { comparisonPaths, pathCrossings } from './comparison'
import type { Leg } from './types'
import type { Rules } from '../astro/rules'

self.onmessage = (event: MessageEvent<({ legs: Leg[] } | { compare: Leg }) & { rules: Rules }>) => {
  const { rules } = event.data
  try {
    if ('compare' in event.data) {
      const paths = comparisonPaths(event.data.compare)
      const results = paths.map(({ leg }, i) => {
        const crossings = pathCrossings(leg, rules)
        self.postMessage({ progress: i + 1 })
        return crossings
      })
      self.postMessage({ results })
    } else self.postMessage({ events: crossingTimes(event.data.legs, rules) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not calculate this trip.' })
  }
}
