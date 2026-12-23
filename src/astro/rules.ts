/** Kept as plain serializable values so a saved trip can retain its original rules. */
export const names = {
  imsak: 'Imsak',
  fajr: 'Fajr',
  isfar: 'Isfar',
  sunrise: 'Sunrise',
  ishraq: 'Ishraq',
  dahwa: 'Legal midday',
  istiwa: 'Istiwa',
  dhuhr: 'Dhuhr',
  asr1: 'Asr · one shadow',
  asr2: 'Asr · two shadows',
  asr: 'Asr',
  isfirar: 'Yellowing',
  sunset: 'Sunset',
  maghrib: 'Maghrib',
  stars: 'Stars appear',
  red: 'Isha · red twilight',
  white: 'Isha · white twilight',
  isha: 'Isha',
  third: 'First third of night',
  half: 'Middle of night',
  lastThird: 'Last third begins',
  midnight: 'Solar midnight',
  transit: 'Solar noon',
} as const
export type EventKey = keyof typeof names
export const mainKeys = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const
export type PrayerKey = (typeof mainKeys)[number]
export const calendarKeys: EventKey[] = [
  'imsak',
  'fajr',
  'isfar',
  'sunrise',
  'ishraq',
  'dahwa',
  'istiwa',
  'dhuhr',
  'asr1',
  'asr2',
  'isfirar',
  'sunset',
  'stars',
  'red',
  'white',
  'third',
  'half',
]
export const schools = {
  hanafi: 'Hanafi',
  maliki: 'Maliki',
  shafii: 'Shafi‘i',
  hanbali: 'Hanbali',
}
export type School = keyof typeof schools
export const highRules = {
  seasonal: 'Opposite season · proportional',
  reference: 'Reference latitude · proportional',
  duration: 'Reference latitude · same interval',
  nearest: 'Nearest regular day',
  moonsighting: 'Moonsighting · seasonal limits',
  seventh: 'One seventh of the night',
  half: 'Middle of the night',
  angle: 'Angle share of the night',
  third: 'First third of the legal night',
  midnight: 'Solar midnight for dawn only',
  none: 'Observed phenomena only',
}
export const highDescriptions: Record<keyof typeof highRules, string> = {
  seasonal:
    'Use the opposite solar declination to estimate the missing fraction of the night. Use a regular latitude if the opposite season also has no sunset.',
  reference: 'Transfer the fraction of night at the reference latitude to this night.',
  duration:
    'Transfer the elapsed minutes between twilight and the horizon crossing at the reference latitude.',
  nearest:
    'Use the closest date with regular twilight at this latitude, preserving its interval from sunrise or sunset.',
  moonsighting:
    'Compare the solar angles with seasonal limits for dawn and general twilight. From 55° in either hemisphere use at most one seventh of the local night.',
  seventh: 'Use one seventh of sunset to sunrise before sunrise and after sunset.',
  half: 'Use the midpoint between sunset and sunrise. Dawn and night prayer may coincide.',
  angle: 'Divide each depression angle by 60 to get the corresponding fraction of the night.',
  third: 'For missing Isha, use one third of the interval from sunset to the following dawn.',
  midnight:
    'Use the lower meridian passage for missing dawn when the Sun sets. Leave missing Isha unestimated.',
  none: 'Leave a time blank when its solar event does not occur. No high-latitude substitution.',
}
export const noonRules = {
  perceptible: 'Perceptible decline · 1 arcminute',
  disk: 'Solar disk clears the meridian',
  transit: 'Meridian passage',
  ottoman: 'Ottoman sunset correction',
}
export const twilightRules = {
  red: 'Red twilight',
  white: 'White twilight',
  seasonal: 'Red in summer, white in winter',
  interval: 'Fixed minutes after sunset',
}
export type Offsets = Record<PrayerKey, number>
export interface Rules {
  method: string
  school: School
  shadow: 1 | 2
  twilight: keyof typeof twilightRules
  noon: keyof typeof noonRules
  high: keyof typeof highRules
  polar: 'proportional' | 'nearest' | 'reference' | 'none'
  portion: 'missing' | 'limit'
  latitude: number
  whiteLatitude: number
  extraFajr: boolean
  maxFajrDelay: number
  imsakAngle: number
  imsakLead: number
  fajrAngle: number
  redAngle: number
  whiteAngle: number
  maghribAngle: number
  fixedIsha: number
  protectInterval: boolean
  dawnPolicy: 'auto' | 'midnight' | 'estimate'
  ramadan: boolean
  nightEnd: 'dawn' | 'fajr' | 'sunrise'
  asrEnd: 'double' | 'yellowing' | 'sunset'
  ishaEnd: 'third' | 'half' | 'dawn'
  fajrEnd: 'isfar' | 'sunrise'
  corrections: 'thesis' | 'standard'
  dip: boolean
  refraction: number
  pressure: number
  temperature: number
  rounding: 'precaution' | 'nearest' | 'up' | 'down'
  offsets: Offsets
  guardOffsets: boolean
}
interface Convention {
  name: string
  dawn: number
  night: number
  fixed?: number
  dusk?: number
  margins?: Partial<Offsets>
}
export const methods: Record<string, Convention> = {
  acaroglu: { name: 'Acaroğlu · four schools', dawn: 18, night: 17 },
  moonsighting: {
    name: 'Moonsighting Committee · seasonal',
    dawn: 18,
    night: 18,
    margins: { dhuhr: 5, maghrib: 3 },
  },
  mwl: { name: 'Muslim World League', dawn: 18, night: 17, margins: { dhuhr: 1 } },
  isna: { name: 'ISNA · North America', dawn: 15, night: 15, margins: { dhuhr: 1 } },
  egypt: { name: 'Egyptian General Authority', dawn: 19.5, night: 17.5, margins: { dhuhr: 1 } },
  karachi: {
    name: 'University of Islamic Sciences, Karachi',
    dawn: 18,
    night: 18,
    margins: { dhuhr: 1 },
  },
  makkah: { name: 'Umm al-Qura · Makkah', dawn: 18.5, night: 17, fixed: 90 },
  dubai: {
    name: 'Dubai',
    dawn: 18.2,
    night: 18.2,
    margins: { sunrise: -3, dhuhr: 3, asr: 3, maghrib: 3 },
  },
  qatar: { name: 'Qatar', dawn: 18, night: 17, fixed: 90 },
  kuwait: { name: 'Kuwait', dawn: 18, night: 17.5 },
  singapore: { name: 'MUIS · Singapore', dawn: 20, night: 18, margins: { dhuhr: 1 } },
  turkey: {
    name: 'Türkiye · angle convention',
    dawn: 18,
    night: 17,
    margins: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 },
  },
  hicret: {
    name: 'Hicret · Germany (angles)',
    dawn: 18,
    night: 16,
    margins: { sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 },
  },
  france: { name: 'Muslims of France', dawn: 12, night: 12 },
  russia: { name: 'Russia · DUM', dawn: 16, night: 15 },
  gulf: { name: 'Gulf region', dawn: 19.5, night: 17, fixed: 90 },
  jordan: { name: 'Jordan · Awqaf', dawn: 18, night: 18, margins: { maghrib: 5 } },
  malaysia: { name: 'Malaysia · 20° convention', dawn: 20, night: 18 },
  indonesia: { name: 'Indonesia · Kemenag', dawn: 20, night: 18 },
  algeria: { name: 'Algeria', dawn: 18, night: 17 },
  morocco: { name: 'Morocco', dawn: 19, night: 17 },
  tunisia: { name: 'Tunisia', dawn: 18, night: 18 },
  lisbon: { name: 'Lisbon · Portugal', dawn: 18, night: 17, margins: { maghrib: 3 }, fixed: 80 },
  tehran: { name: 'Institute of Geophysics, Tehran', dawn: 17.7, night: 14, dusk: 4.5 },
  jafari: { name: 'Ja‘fari · Leva Institute', dawn: 16, night: 14, dusk: 4 },
  custom: { name: 'Custom angles', dawn: 18, night: 17 },
}

export function schoolDefaults(
  school: School,
): Pick<Rules, 'school' | 'shadow' | 'ishaEnd' | 'fajrEnd' | 'asrEnd'> {
  return {
    school,
    shadow: school === 'hanafi' ? 2 : 1,
    ishaEnd: school === 'hanafi' ? 'half' : 'third',
    fajrEnd: school === 'maliki' || school === 'shafii' ? 'isfar' : 'sunrise',
    asrEnd: school === 'shafii' || school === 'hanbali' ? 'double' : 'yellowing',
  }
}

export function convention(method = 'acaroglu', school: School = 'shafii'): Rules {
  const spec = methods[method] || methods.acaroglu
  const thesis = spec === methods.acaroglu
  return {
    method,
    ...schoolDefaults(school),
    twilight: spec.fixed ? 'interval' : 'red',
    noon: thesis ? 'perceptible' : 'transit',
    high: thesis ? 'seasonal' : method === 'moonsighting' ? 'moonsighting' : 'angle',
    polar: 'proportional',
    portion: thesis ? 'missing' : 'limit',
    latitude: 45,
    whiteLatitude: 42.5,
    extraFajr: thesis,
    maxFajrDelay: thesis ? 20 : 0,
    imsakAngle: 19,
    imsakLead: 10,
    fajrAngle: spec.dawn,
    redAngle: spec.night,
    whiteAngle: 19,
    maghribAngle: spec.dusk ?? 0,
    fixedIsha: spec.fixed ?? 90,
    protectInterval: true,
    dawnPolicy: 'auto',
    ramadan: false,
    nightEnd: thesis ? 'dawn' : spec.dusk ? 'fajr' : 'sunrise',
    corrections: thesis ? 'thesis' : 'standard',
    dip: true,
    refraction: thesis ? 60 : 34,
    pressure: 1010,
    temperature: 10,
    rounding: thesis ? 'precaution' : method === 'singapore' ? 'up' : 'nearest',
    offsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, ...spec.margins },
    guardOffsets: true,
  }
}

const floorKeys = new Set<EventKey>([
  'imsak',
  'dahwa',
  'istiwa',
  'isfirar',
  'stars',
  'third',
  'half',
  'lastThird',
])
export function earliest(key: EventKey) {
  return floorKeys.has(key)
}
export function rounded(time: number, key: EventKey, rule: Rules['rounding']) {
  const fn =
    rule === 'nearest'
      ? Math.round
      : rule === 'down' || (rule === 'precaution' && (key === 'sunrise' || earliest(key)))
        ? Math.floor
        : Math.ceil
  return fn(time / 60000) * 60000
}
