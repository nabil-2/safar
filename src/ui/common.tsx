import { createPortal } from 'react-dom'
import { useState, useRef, useEffect, useId, type ReactNode } from 'react'
import {
  AlertCircle,
  Check,
  ChevronDown,
  LoaderCircle,
  X,
  Plane,
  BusFront,
  TrainFront,
  CarFront,
  Route,
  Clock,
  Info,
} from 'lucide-react'
import type { Mode } from '../travel/types'
import type { Basis } from '../astro/schedule'
import type { EventKey } from '../astro/rules'
import { duration } from '../geo/time'

export const modeIcons: Record<Mode, typeof Plane> = {
  flight: Plane,
  bus: BusFront,
  rail: TrainFront,
  road: CarFront,
  track: Route,
  layover: Clock,
}
export const basisLabel: Record<Basis, string> = {
  solar: 'Solar calculation',
  adjusted: 'Adjusted angle or dawn interval',
  interval: 'Time interval',
  midnight: 'Lower meridian passage',
  seasonal: 'Opposite-season estimate',
  reference: 'Reference latitude',
  duration: 'Reference time interval',
  nearest: 'Nearest regular date',
  fraction: 'Fraction of the night',
  moonsighting: 'Moonsighting seasonal limit',
  'short-night': 'Short night · twilight replaces the fixed interval',
  polar: 'Polar estimate',
  unavailable: 'No crossing',
  cutoff: 'Five-minute twilight safeguard',
}

export function markHeight(h: number, feet: boolean) {
  return Math.round(feet ? h / 0.3048 : h).toLocaleString('en-US') + (feet ? ' ft' : ' m')
}
export function km(v: number) {
  return v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 1 : 0 }) + ' km'
}
export function useNow(frequency = 1000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const id = setInterval(update, frequency)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', update)
    }
  }, [frequency])
  return now
}
export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}
export function Wait({ children }: { children?: ReactNode }) {
  return (
    <span className="inline">
      <LoaderCircle size={17} className="spin" />
      {children}
    </span>
  )
}
export function Notice({
  children,
  kind = 'note',
}: {
  children: ReactNode
  kind?: 'bad' | 'good' | 'note'
}) {
  const Icon = kind === 'bad' ? AlertCircle : kind === 'good' ? Check : Info
  return (
    <div className={'notice ' + kind} role={kind === 'bad' ? 'alert' : 'status'}>
      <Icon size={17} />
      <div>{children}</div>
    </div>
  )
}
export const errorText = (e: unknown) =>
  e instanceof Error
    ? e.name === 'TimeoutError'
      ? 'The service took too long to respond. Try again or use the offline options.'
      : e.message === 'Failed to fetch'
        ? 'Could not reach the service. Check your connection or use offline planning.'
        : e.message
    : 'The request could not be completed.'
export function countdown(ms: number) {
  if (ms < 60000) return 'Less than a minute'
  return duration(ms)
}

export function Logo() {
  return (
    <span className="brand">
      <svg viewBox="0 0 46 42" width="44" height="41" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 30Q11 20 21 28T42 28M8 36Q16 31 22 35T36 36" />
          <path d="M8 24a14.7 14.7 0 0 1 29-1" />
        </g>
        <path d="M23 2l1.5 4.5L29 8l-4.5 1.5L23 14l-1.5-4.5L17 8l4.5-1.5Z" fill="var(--gold)" />
        <path
          d="M29 13a8.6 8.6 0 1 1-13.5 8.5c2.6 2 6.7 2 9.6.1 3-2 4.3-5.3 3.9-8.6"
          fill="currentColor"
        />
      </svg>
      Safar
    </span>
  )
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  footer,
}: {
  title: string
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  wide?: boolean
  footer?: ReactNode
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const id = useId()
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    const el = modal.current!
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    el.showModal()
    return () => {
      el.close()
      document.body.style.overflow = prev
    }
  }, [])
  return createPortal(
    <dialog
      ref={modal}
      aria-labelledby={id}
      className={'modal' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        ref.current()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            ref.current()
        }
      }}
    >
      <div className="modal-head split">
        <div>
          <h2 id={id}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          type="button"
          className="icon-btn ghost"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </div>
      <div className="modal-content">{children}</div>
      {footer && <div className="modal-footer">{footer}</div>}
    </dialog>,
    document.body,
  )
}

export function Numeric({
  value,
  onChange,
  label,
  unit,
  min,
  max,
  step = 0.1,
  help,
  disabled = false,
}: {
  value: number
  onChange: (n: number) => void
  label: string
  unit?: string
  min: number
  max: number
  step?: number
  help?: string
  disabled?: boolean
}) {
  const [draft, setDraft] = useState(String(value))
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== ref.current) setDraft(String(value))
  }, [value])
  return (
    <label className="form-field">
      <span>{label}</span>
      <div className="unit-field">
        <input
          type="number"
          disabled={disabled}
          ref={ref}
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={draft}
          onChange={(e) => {
            const s = e.target.value
            setDraft(s)
            const v = e.target.valueAsNumber
            if (Number.isFinite(v) && v >= min && v <= max) onChange(v)
          }}
          onBlur={() => {
            const n = Number(draft)
            if (!draft || !Number.isFinite(n)) setDraft(String(value))
            else {
              const v = Math.min(max, Math.max(min, n))
              setDraft(String(v))
              if (v !== value) onChange(v)
            }
          }}
        />
        {unit && <em>{unit}</em>}
      </div>
      {help && <small>{help}</small>}
    </label>
  )
}

export function Select<T extends string>({
  label,
  value,
  choices,
  onChange,
  help,
  disabled = false,
}: {
  label: string
  value: T
  choices: Record<T, string>
  onChange: (v: T) => void
  help?: ReactNode
  disabled?: boolean
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <div className="select-field">
        <select disabled={disabled} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {Object.entries(choices).map(([v, name]) => (
            <option key={v} value={v}>
              {String(name)}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
      {help && <small>{help}</small>}
    </label>
  )
}

export function Switch({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="toggle">
      <div>
        <strong>{title}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

export function Tabs<T extends string>({
  items,
  active,
  onChange,
  aria,
}: {
  items: Record<T, ReactNode>
  active: T
  onChange: (v: T) => void
  aria: string
}) {
  return (
    <div className="tabs" role="group" aria-label={aria}>
      {(Object.keys(items) as T[]).map((k) => (
        <button type="button" aria-pressed={active === k} key={k} onClick={() => onChange(k)}>
          {items[k]}
        </button>
      ))}
    </div>
  )
}

export function PrayerIcon({ event }: { event: EventKey }) {
  const fajr = event === 'fajr' || event === 'imsak'
  const night =
    event === 'isha' ||
    event === 'third' ||
    event === 'lastThird' ||
    event === 'half' ||
    event === 'white' ||
    event === 'red'
  const asr = event.startsWith('asr')
  const rise = event === 'sunrise' || event === 'ishraq'
  const set = event === 'maghrib' || event === 'sunset'
  const tone = fajr
    ? '#8a83c7'
    : night
      ? '#526fa1'
      : rise
        ? '#e4a130'
        : asr
          ? '#dc9143'
          : set
            ? '#d77656'
            : '#e6a333'
  return (
    <svg
      className="prayer-icon"
      width="26"
      height="26"
      viewBox="0 0 28 28"
      stroke={tone}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      {night ? (
        <>
          <path
            fill={tone}
            fillOpacity=".15"
            d="M22.7 17.9A9.6 9.6 0 0 1 10.1 5.3a9.9 9.9 0 1 0 12.6 12.6Z"
          />
          <path d="M19 3.5v6M16 6.5h6M24 10v3m-1.5-1.5h3" />
        </>
      ) : fajr || rise || set ? (
        <>
          <path fill={tone} fillOpacity=".2" d="M7.6 18a6.4 6.4 0 0 1 12.8 0" />
          <path d="m3.3 12.8 2.2 1m3-5.6 1.2 2m9.8-2-1.2 2m6.4 2.6-2.2 1M2.5 18.5h23M6 22h16" />
          {fajr ? (
            <path d="M14 4v5m-2.5-2.5h5M10 25h8" />
          ) : rise ? (
            <path d="M14 8V2.6m-2.5 2.6L14 2.6l2.5 2.6" />
          ) : (
            <path d="M14 2.5V8m-2.5-2.6L14 8l2.5-2.6" />
          )}
        </>
      ) : (
        <>
          <circle
            cx={asr ? 12 : 14}
            cy={asr ? 12 : 14}
            r={asr ? 5 : 6.4}
            fill={tone}
            fillOpacity=".2"
          />
          <g transform={asr ? 'translate(0 0) scale(.86)' : ''}>
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d="M14 2v3" transform={'rotate(' + i * 45 + ' 14 14)'} />
            ))}
          </g>
          {asr && (
            <path
              d="M10 23a3.5 3.5 0 0 1 1-6.9 5.6 5.6 0 0 1 10.8.6 2.8 2.8 0 0 1 0 5.6Z"
              fill="var(--surface)"
            />
          )}
        </>
      )}
    </svg>
  )
}
