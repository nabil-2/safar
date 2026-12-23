import { useMemo, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sun,
  MoonStar,
  type LucideIcon,
} from 'lucide-react'
import {
  convention,
  highDescriptions,
  highRules,
  mainKeys,
  methods,
  names,
  noonRules,
  schoolDefaults,
  schools,
  twilightRules,
  type Rules,
} from '../astro/rules'
import { displayTime, schedule } from '../astro/schedule'
import { clock } from '../geo/time'
import type { Prefs } from '../storage/local'
import { Modal, Numeric, Select, Switch, Tabs } from './common'
import type { ReactNode } from 'react'

const chooseMethod = Object.fromEntries(Object.entries(methods).map(([k, v]) => [k, v.name]))
const titles = { rules: 'Calculation', display: 'Display', about: 'About Safar' }
export type SettingsTab = keyof typeof titles
const source = 'https://github.com/nabil-2/safar'
function Group({
  name,
  icon: Icon,
  children,
  open = false,
}: {
  name: string
  icon: LucideIcon
  children: ReactNode
  open?: boolean
}) {
  return (
    <details className="settings-group" open={open || undefined}>
      <summary>
        <Icon size={18} />
        {name}
        <ChevronDown size={17} className="arrow" />
      </summary>
      <div className="form-stack">{children}</div>
    </details>
  )
}
type NumericRule = { [K in keyof Rules]: Rules[K] extends number ? K : never }[keyof Rules]
export function Settings({
  prefs,
  onApply,
  onClose,
  initial = 'rules',
}: {
  prefs: Prefs
  onApply: (v: Prefs) => void
  onClose: () => void
  initial?: SettingsTab
}) {
  const [values, set] = useState(prefs)
  const [tab, setTab] = useState(initial)
  const r = values.rules
  const change = (patch: Partial<Rules>) => set((v) => ({ ...v, rules: { ...v.rules, ...patch } }))
  const number = (
    key: NumericRule,
    label: string,
    unit: string,
    max: number,
    min = 0,
    step = 1,
    help?: string,
  ) => (
    <Numeric
      label={label}
      value={r[key]}
      min={min}
      max={max}
      step={step}
      onChange={(v) => change({ [key]: v })}
      unit={unit}
      help={help}
    />
  )
  const original = useMemo(() => schedule(prefs.place, Date.now(), prefs.rules), [prefs])
  const preview = useMemo(() => schedule(prefs.place, Date.now(), r), [r, prefs.place])
  const z = values.place.zone
  const invalid = mainKeys.some(
    (k, i) =>
      i > 0 &&
      preview[k].time != null &&
      preview[mainKeys[i - 1]].time != null &&
      preview[k].time! < preview[mainKeys[i - 1]].time!,
  )
  return (
    <Modal
      title="Settings"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="text-btn" onClick={() => set((p) => ({ ...p, rules: convention() }))}>
            <RotateCcw size={15} /> Reset calculations
          </button>
          <button
            className="primary"
            onClick={() => {
              onApply(values)
              onClose()
            }}
          >
            <Check size={17} />
            Apply settings
          </button>
        </>
      }
    >
      <Tabs active={tab} onChange={setTab} aria="Settings category" items={titles} />
      {tab === 'rules' ? (
        <>
          <section className="preview-table">
            <p>Today in {prefs.place.name}</p>
            <div>
              {mainKeys.map((key) => {
                const before = displayTime(original, key, prefs.rules),
                  after = displayTime(preview, key, r)
                return (
                  <div key={key} className={after === before ? '' : 'changed'}>
                    <small>{names[key]}</small>
                    <strong>{clock(after, z, values.twelve)}</strong>
                    {after !== before && <del>{clock(before, z, values.twelve)}</del>}
                  </div>
                )
              })}
            </div>
            {invalid && (
              <p className="warning">
                These choices change the order of today’s times. Check angles and offsets.
              </p>
            )}
          </section>
          <div className="form-stack">
            <Select
              label="Calculation method"
              choices={chooseMethod}
              value={r.method}
              onChange={(m) => change(m === 'custom' ? { method: m } : convention(m, r.school))}
              help={
                r.method === 'acaroglu'
                  ? 'Research profile based on Harun Acaroğlu’s doctoral thesis, adapted for an individual traveller.'
                  : 'Presets use published conventions. Local timetables may differ.'
              }
            />
            <div className="field-pair">
              <Select
                label="School (madhhab)"
                choices={schools}
                value={r.school}
                onChange={(v) => change(schoolDefaults(v))}
              />
              <Select
                label="Asr shadow length"
                choices={{ one: 'One length', two: 'Two lengths' }}
                value={r.shadow === 1 ? 'one' : 'two'}
                onChange={(v) => change({ shadow: v === 'one' ? 1 : 2 })}
              />
            </div>
            <p className="hint">
              A school sets the Asr default and preferred boundaries. Adjust twilight separately,
              including the white twilight option in the Hanafi school.
            </p>
            <Select
              label="Beginning of Isha"
              value={r.twilight}
              choices={twilightRules}
              onChange={(twilight) => change({ twilight })}
            />
            {r.twilight === 'interval' && (
              <>
                {number('fixedIsha', 'Minutes from sunset', 'min', 240, 5)}
                <Switch
                  title="Ramadan interval"
                  hint="Add 30 minutes to the fixed interval for this schedule."
                  checked={r.ramadan}
                  onChange={(ramadan) => change({ ramadan })}
                />
              </>
            )}
            <Select
              label="Short nights and missing twilight"
              value={r.high}
              choices={highRules}
              onChange={(high) => change({ high })}
              help={highDescriptions[r.high]}
            />
          </div>
          <div className="groups">
            <Group name="High latitudes and polar regions" icon={Snowflake}>
              <Select
                label="No sunrise or sunset"
                choices={{
                  proportional: 'Scale between available events',
                  reference: 'Reference latitude times',
                  nearest: 'Nearest regular date',
                  none: 'Leave missing times blank',
                }}
                value={r.polar}
                onChange={(polar) => change({ polar })}
                disabled={r.high === 'none'}
                help={
                  r.high === 'none'
                    ? 'Observed-only mode disables estimates.'
                    : 'Applies in both hemispheres. If the nearest day is unavailable, the reference latitude supplies the intervals.'
                }
              />
              <div className="field-pair">
                {number('latitude', 'Reference latitude', '°', 48, 0, 0.5)}
                {number('whiteLatitude', 'White twilight latitude', '°', 55, 0, 0.5)}
              </div>
              <Select
                label="Night fraction"
                choices={{
                  missing: 'Only when twilight is absent',
                  limit: 'Also limit long twilight intervals',
                }}
                value={r.portion}
                onChange={(portion) => change({ portion })}
                help="Applies to the middle, seventh and angle-share methods."
              />
            </Group>
            <Group name="Dawn, noon and twilight" icon={Sun}>
              <Switch
                title="Separate Imsak and Fajr angles"
                hint="Use an earlier dawn calculation for the fasting cutoff."
                checked={r.extraFajr}
                onChange={(extraFajr) => change({ extraFajr })}
              />
              <div className="field-pair">
                {r.extraFajr
                  ? number('imsakAngle', 'Imsak depression', '°', 30, 1, 0.1)
                  : number('imsakLead', 'Before Fajr', 'min', 60)}
                {number('fajrAngle', 'Fajr depression', '°', 30, 1, 0.1)}
              </div>
              {r.extraFajr &&
                r.corrections === 'thesis' &&
                number(
                  'maxFajrDelay',
                  'Maximum Fajr delay from Imsak',
                  'min',
                  120,
                  0,
                  1,
                  'Zero disables the cap. The research profile uses 20 minutes.',
                )}
              <Select
                label="Beginning of Dhuhr"
                value={r.noon}
                choices={noonRules}
                onChange={(noon) => change({ noon })}
              />
              {number(
                'maghribAngle',
                'Maghrib depression',
                '°',
                12,
                0,
                0.1,
                'Zero uses disappearance of the disk at sunset.',
              )}
              <div className="field-pair">
                {number('redAngle', 'Red twilight', '°', 30, 1, 0.1)}
                {number('whiteAngle', 'White twilight', '°', 30, 1, 0.1)}
              </div>
            </Group>
            <Group name="Preferred periods and night limits" icon={MoonStar}>
              <p className="hint">
                These are optional reference markers. They do not decide whether prayers may be
                combined or postponed.
              </p>
              <Select
                label="Fajr reference end"
                value={r.fajrEnd}
                choices={{ sunrise: 'Sunrise', isfar: 'Isfar · brightening' }}
                onChange={(fajrEnd) => change({ fajrEnd })}
              />
              <Select
                label="Asr reference end"
                value={r.asrEnd}
                choices={{
                  double: 'Second shadow',
                  yellowing: 'Yellowing of the Sun',
                  sunset: 'Sunset',
                }}
                onChange={(asrEnd) => change({ asrEnd })}
              />
              <Select
                label="Isha reference end"
                value={r.ishaEnd}
                choices={{
                  third: 'First third of night',
                  half: 'Middle of night',
                  dawn: 'Next dawn',
                }}
                onChange={(ishaEnd) => change({ ishaEnd })}
              />
              <Select
                label="Calculate night fractions from sunset until"
                value={r.nightEnd}
                choices={{
                  dawn: 'Next true dawn',
                  fajr: 'Next Fajr prayer',
                  sunrise: 'Next sunrise',
                }}
                onChange={(nightEnd) => change({ nightEnd })}
              />
            </Group>
            <Group name="Altitude, refraction and corrections" icon={SlidersHorizontal}>
              <Switch
                title="Account for height above the horizon"
                hint="Changes rise, set and twilight for the observer’s local height, including during a flight."
                checked={r.dip}
                onChange={(dip) => change({ dip })}
              />
              <Select
                label="Solar corrections"
                value={r.corrections}
                choices={{
                  thesis: 'Thesis · limb, parallax and twilight limits',
                  standard: 'Conventional solar disk and angles',
                }}
                onChange={(corrections) => change({ corrections })}
              />
              {number(
                'refraction',
                'Horizon refraction',
                'arcmin',
                120,
                0,
                1,
                'Acaroğlu uses 60′. Conventional tables often use 34′. Atmospheric conditions vary.',
              )}
              <div className="field-pair">
                {number('pressure', 'Air pressure', 'hPa', 1100, 10)}
                {number('temperature', 'Air temperature', '°C', 65, -95)}
              </div>
              <p className="hint">
                Pressure and temperature adjust refraction for shadows and daylight markers. The
                horizon uses the fixed value above.
              </p>
            </Group>
            <Group name="Rounding and minute offsets" icon={SlidersHorizontal}>
              <Select
                label="Round times"
                choices={{
                  precaution: 'Precaution · varies by event',
                  nearest: 'Nearest minute',
                  down: 'Earlier minute',
                  up: 'Later minute',
                }}
                value={r.rounding}
                onChange={(rounding) => change({ rounding })}
              />
              <div className="field-trio">
                {mainKeys.map((k) => (
                  <Numeric
                    key={k}
                    label={names[k]}
                    min={-120}
                    max={120}
                    step={1}
                    value={r.offsets[k]}
                    unit="min"
                    onChange={(n) => change({ offsets: { ...r.offsets, [k]: n } })}
                  />
                ))}
              </div>
              <p className="hint">
                Values include the preset’s margins. Negative values bring an event earlier.
              </p>
            </Group>
          </div>
          <a
            className="external"
            href={source + '/blob/main/docs/calculations.md'}
            target="_blank"
            rel="noreferrer"
          >
            <BookOpen size={16} /> Read the calculation notes
          </a>
        </>
      ) : tab === 'display' ? (
        <div className="form-stack display-prefs">
          <Select
            label="Appearance"
            choices={{ system: 'Match device', day: 'Light', night: 'Dark' }}
            value={values.theme}
            onChange={(theme) => set({ ...values, theme })}
          />
          <Switch
            title="12-hour clock"
            checked={values.twelve}
            onChange={(twelve) => set({ ...values, twelve })}
          />
          <Switch
            title="Heights in feet"
            checked={values.feet}
            onChange={(feet) => set({ ...values, feet })}
            hint="Use feet for displayed altitudes. Track files retain their original units."
          />
          <Numeric
            label="Hijri date adjustment"
            min={-2}
            max={2}
            step={1}
            unit="days"
            value={values.hijriShift}
            onChange={(n) => set({ ...values, hijriShift: n })}
            help="The calendar uses the device’s Umm al-Qura conversion where available. Local moon sightings can differ."
          />
        </div>
      ) : (
        <div className="prose">
          <h3>Prayer times for the journey</h3>
          <p>
            Safar calculates the Sun’s position on your device. It uses Harun Acaroğlu’s doctoral
            research at Humboldt University in Berlin as its default reference. The calculations are
            estimates. Check local guidance for religious decisions and unusual conditions.
          </p>
          <h3>Using Safar offline</h3>
          <p>
            Open the app online once and wait for the offline check. Plan a trip, then select Save
            offline. Keep the same browser and device. An exported travel file gives you a backup if
            the browser clears saved data.
          </p>
          <h3>Location and privacy</h3>
          <p>
            Your places, settings and journeys stay in this browser. Safar has no account or
            advertising. Device location is requested only when you choose it. The host can log file
            requests. Optional online searches send the query or route to external services.
          </p>
          <p>
            OpenStreetMap contributors supply street and routing data. OSRM and BRouter receive
            selected stops, Photon receives address searches, and Mapzen terrain on AWS receives
            requested tile coordinates. The online archive at adsb.aero receives flight searches.
            Flights are based on adsb.lol observations under the Open Database License.
          </p>
          <p>
            <a href={source + '/blob/main/docs/data.md'} target="_blank" rel="noreferrer">
              Data sources, coverage and credits
            </a>{' '}
            ·{' '}
            <a href={source} target="_blank" rel="noreferrer">
              View on GitHub
            </a>{' '}
            ·{' '}
            <a href="./notices.txt" target="_blank" rel="noreferrer">
              Software credits
            </a>
          </p>
        </div>
      )}
    </Modal>
  )
}
