import { DAY, lerp } from './math'

// Coefficients in minutes for Fajr and general Shafaq. See the MWC functions
// of latitude and seasons, sections 11.1–2. The two hemispheres count from
// their own winter solstice. Use the date at local solar noon so advancing
// the clock at a civil border cannot move a twilight boundary.
const phases = [0, 91, 137, 183, 229, 275, 366]
const offsets = {
  dawn: [28.65, 19.44, 32.74, 48.1],
  night: [25.6, 2.05, -9.21, 6.14],
}

export function seasonalMinutes(near: number, lat: number, lon: number, am: boolean) {
  const day = Math.floor(near / DAY + lon / 360)
  const year = new Date(day * DAY).getUTCFullYear()
  const winter = (y: number) => Date.UTC(y, lat >= 0 ? 11 : 5, 21) / DAY
  const days = day - (day < winter(year) ? winter(year - 1) : winter(year))
  const span = phases.findIndex((phase) => phase > days) - 1
  const fraction = (days - phases[span]) / (phases[span + 1] - phases[span])
  const values = am ? offsets.dawn : offsets.night
  const value = (i: number) => values[Math.min(i, 6 - i)]
  const extra = lerp(value(span), value(span + 1), fraction)
  return 75 + (extra * Math.min(60, Math.abs(lat))) / 55
}
