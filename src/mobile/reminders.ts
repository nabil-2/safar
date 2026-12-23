import { LocalNotifications } from '@capacitor/local-notifications'
import { Preferences } from '@capacitor/preferences'
import type { Prefs } from '../storage/local'
import type { Journey } from '../travel/types'
import { android } from './platform'
import { notifications, reminderPlan, storedChoices, type AlertChoices } from './reminderPlan'

const key = 'safar.reminders.v1'
export const denied =
  'Allow notifications for Safar in your device settings to receive prayer reminders.'
export async function permission() {
  let { display } = await LocalNotifications.checkPermissions()
  if (display === 'prompt' || display === 'prompt-with-rationale') {
    display = (await LocalNotifications.requestPermissions()).display
  }
  if (display !== 'granted') throw new Error(denied)
}
export async function exactAllowed() {
  if (!android) return true
  return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted'
}
export function changeExact() {
  return LocalNotifications.changeExactNotificationSetting()
}

// No remote push service. Only schedule future instants, preserving any alarms
// that are already correct when the app returns to the foreground.
async function reconcile(trips: Journey[], prefs: Prefs, choices: AlertChoices) {
  const { display } = await LocalNotifications.checkPermissions()
  const enabled = display === 'granted'
  const precise = await exactAllowed()
  const plan = reminderPlan(prefs, trips, choices, Date.now())
  const wanted = enabled ? notifications(plan, precise) : []
  const pending = (await LocalNotifications.getPending()).notifications
  const remove = pending
    .filter((n) => !wanted.some((w) => w.id === Number(n.id)))
    .map((n) => ({ id: Number(n.id) }))
  if (remove.length) await LocalNotifications.cancel({ notifications: remove })
  const missing = wanted.filter((w) => !pending.some((n) => Number(n.id) === w.id))
  if (missing.length) await LocalNotifications.schedule({ notifications: missing })
  return { choices, enabled, precise, plan }
}

export type ReminderState = Awaited<ReturnType<typeof reconcile>>
let queue: Promise<unknown> = Promise.resolve()
export function refresh(trips: Journey[], prefs: Prefs, changed?: AlertChoices) {
  // A permission sheet can send the app to the background during a save.
  // Serialize updates so the subsequent resume cannot restore older alarms.
  const job = queue.then(async () => {
    const { value } = await Preferences.get({ key })
    const previous = storedChoices(value, trips)
    const choices = changed ?? previous
    const serialized = JSON.stringify(choices)
    if (!value && !changed)
      return { choices, enabled: false, precise: false, plan: { scheduled: [], later: [] } }
    try {
      const result = await reconcile(trips, prefs, choices)
      if (value !== serialized) await Preferences.set({ key, value: serialized })
      return result
    } catch (error) {
      if (changed) await reconcile(trips, prefs, previous).catch(() => {})
      throw error
    }
  })
  queue = job.catch(() => {})
  return job
}
