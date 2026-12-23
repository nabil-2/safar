import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Preferences } from '@capacitor/preferences'
import type { Journey } from '../travel/types'
import { makeID } from '../storage/local'
import { writeText } from './files'

const directory = Directory.LibraryNoCloud
const prefix = 'trip:'
const fileName = (id: string) => 'journeys/' + id + '.json'
const valid = (value: string | null): value is string => !!value && /^[a-z0-9-]+$/.test(value)

async function forget(revision: string | null) {
  if (valid(revision)) {
    await Filesystem.deleteFile({ path: fileName(revision), directory }).catch(() => {})
  }
}

// Publish a revision only after the whole file has reached the device. A failed
// write must leave the previous trip, including its original timetable, intact.
export async function saveNativeTrip(journey: Journey) {
  const key = prefix + journey.id
  const { value: previous } = await Preferences.get({ key })
  const revision = makeID()
  try {
    await writeText(directory, fileName(revision), JSON.stringify(journey))
    await Preferences.set({ key, value: revision })
  } catch (e) {
    await forget(revision)
    throw e
  }
  await forget(previous)
}

export async function removeNativeTrip(id: string) {
  const key = prefix + id
  const { value } = await Preferences.get({ key })
  await Preferences.remove({ key })
  await forget(value)
}

export async function nativeTrips() {
  const { keys } = await Preferences.keys()
  const trips: Journey[] = []
  let skipped = 0
  for (const key of keys.filter((k) => k.startsWith(prefix))) {
    try {
      const { value } = await Preferences.get({ key })
      if (!valid(value)) throw new Error('Trip reference missing')
      const { data } = await Filesystem.readFile({
        path: fileName(value),
        directory,
        encoding: Encoding.UTF8,
      })
      const trip: Journey = JSON.parse(String(data))
      if (prefix + trip.id !== key || trip.version !== 1 || !trip.legs?.length)
        throw new Error('Invalid trip')
      trips.push(trip)
    } catch {
      skipped++
    }
  }
  if (skipped) window.dispatchEvent(new Event('safar-storage-warning'))
  return trips
}
