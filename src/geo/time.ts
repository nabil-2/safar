import lookup from '@photostructure/tz-lookup'
import { DAY, HOUR, MIN, type Coordinate } from '../astro/math'

export function validZone(zone: string): boolean {
  try {
    if (!zone) return false
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export function zoneAt({ lat, lon }: Coordinate) {
  try {
    const name = lookup(lat, lon)
    return validZone(name) ? name : 'UTC'
  } catch {
    return 'UTC'
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>()
export function fmt(zone: string, options: Intl.DateTimeFormatOptions) {
  const key = zone + JSON.stringify(options)
  let f = formatters.get(key)
  if (!f) {
    if (formatters.size > 256) formatters.clear()
    f = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: zone })
    formatters.set(key, f)
  }
  return f
}

export function parts(time: number, zone: string) {
  const tokens = fmt(zone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(time)
  return Object.fromEntries(tokens.map(({ type, value }) => [type, value])) as Record<
    string,
    string
  >
}

export function localDate(time: number, zone: string) {
  const p = parts(time, zone)
  return p.year + '-' + p.month + '-' + p.day
}

export function localClock(time: number, zone: string) {
  const p = parts(time, zone)
  return p.hour + ':' + p.minute
}

export function clock(time: number | null, zone: string, twelve = false, seconds = false) {
  if (time == null || !Number.isFinite(time)) return '—'
  return fmt(zone, {
    hour: twelve ? 'numeric' : '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
    hourCycle: twelve ? 'h12' : 'h23',
  })
    .format(time)
    .replace(/ (am|pm)/, (s) => s.toUpperCase())
}

export function offsetAt(time: number, zone: string) {
  const p = parts(time, zone)
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return (local - Math.floor(time / 1000) * 1000) / MIN
}

export function zoneLabel(time: number, zone: string) {
  const offset = offsetAt(time, zone)
  const m = Math.abs(offset)
  return offset === 0
    ? 'UTC'
    : 'UTC' +
        (offset > 0 ? '+' : '−') +
        Math.floor(m / 60) +
        (m % 60 ? ':' + String(m % 60).padStart(2, '0') : '')
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(date + 'T12:00Z') + days * DAY).toISOString().slice(0, 10)
}

/** A local time may identify zero, one or two real instants. Keep both in
 * a fall-back overlap, reject nonexistent hours and skipped calendar days. */
export function candidates(date: string, time: string, zone: string): number[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !validZone(zone))
    return []
  const wall = Date.parse(date + 'T' + time + ':00Z')
  if (!Number.isFinite(wall)) return []
  const offsets = new Set([-36, -12, 0, 12, 36].map((h) => offsetAt(wall + h * HOUR, zone)))
  return [...offsets]
    .map((o) => wall - o * MIN)
    .filter((t) => localDate(t, zone) === date && localClock(t, zone) === time)
    .sort((a, b) => a - b)
}

export function instant(date: string, time: string, zone: string, later = false): number {
  const choices = candidates(date, time, zone)
  if (!choices.length)
    throw new RangeError(
      'That local time does not exist in ' + zone + '. Check the date and clock change.',
    )
  return choices[later ? choices.length - 1 : 0]
}

export function duration(ms: number) {
  const minutes = Math.max(0, Math.round(ms / MIN))
  return [
    minutes >= 1440 ? Math.floor(minutes / 1440) + 'd' : '',
    minutes >= 60 ? (Math.floor(minutes / 60) % 24) + 'h' : '',
    minutes % 60 || minutes < 60 ? (minutes % 60) + 'm' : '',
  ]
    .filter(Boolean)
    .join(' ')
}
export function stepOffset(ms: number) {
  const seconds = Math.round(ms / 1000)
  return seconds === 0
    ? 'Departure'
    : seconds < 60
      ? seconds + 's from departure'
      : duration(ms) + ' from departure'
}

export const dateLabel = (time: number, zone: string, year = false) =>
  fmt(zone, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
  }).format(time)

export function dayDifference(first: string, second: string) {
  return Math.round((Date.parse(second) - Date.parse(first)) / DAY)
}

const hijriMonths = [
  'Muharram',
  'Safar',
  'Rabi al-Awwal',
  'Rabi al-Thani',
  'Jumada al-Ula',
  'Jumada al-Thania',
  'Rajab',
  'Sha’ban',
  'Ramadan',
  'Shawwal',
  'Dhu al-Qi’dah',
  'Dhu al-Hijjah',
]
export function hijriLabel(time: number, zone: string, adjustment = 0) {
  try {
    const formatter = fmt(zone, {
      calendar: 'islamic-umalqura',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    })
    if (!formatter.resolvedOptions().calendar.includes('islamic')) return ''
    // Some Android WebViews supply Gregorian month names and a BC era
    // alongside the correct numeric Umm al-Qura calendar parts.
    const parts = formatter.formatToParts(time + adjustment * DAY)
    const get = (kind: string) => Number(parts.find((p) => p.type === kind)?.value)
    const month = hijriMonths[get('month') - 1]
    return month && get('day') && get('year') > 0
      ? get('day') + ' ' + month + ' ' + get('year') + ' AH'
      : ''
  } catch {
    return ''
  }
}
