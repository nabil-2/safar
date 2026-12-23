import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Bell,
  BellRing,
  Bookmark,
  CircleHelp,
  Clock3,
  Download,
  Moon,
  Route,
  Settings2,
  Sun,
} from 'lucide-react'
import { keepPrefs, preferences, savedTrips, type Prefs } from './storage/local'
import { firstTime, lastTime } from './travel/path'
import { installed } from './mobile/platform'
import type { Journey } from './travel/types'
import { Today } from './ui/Today'
import { Logo, Wait } from './ui/common'
import { OfflineBadge, OfflineDialog, useOffline } from './ui/Offline'
import type { SettingsTab } from './ui/Settings'
import './ui/app.css'

const LocationDialog = lazy(() =>
  import('./ui/Location').then((m) => ({ default: m.LocationDialog })),
)
const Settings = lazy(() => import('./ui/Settings').then((m) => ({ default: m.Settings })))
const Trips = lazy(() => import('./ui/Trips'))
const Reminders = lazy(() => import('./mobile/ReminderPanel'))
const pages = {
  today: { text: 'Today', icon: Clock3 },
  plan: { text: 'Trip planner', icon: Route },
  saved: { text: 'Saved trips', icon: Bookmark },
}
export type Page = keyof typeof pages
function route(): Page {
  const part = window.location.hash.slice(1).split('/')[0]
  return part === 'plan' || part === 'saved' ? part : 'today'
}

function App() {
  const [page, setPage] = useState<Page>(route)
  const [url, setUrl] = useState(location.hash)
  const [started, start] = useState(page !== 'today')
  const [prefs, setPrefs] = useState(preferences)
  const [config, openSettings] = useState<SettingsTab>()
  const [place, setPlace] = useState(false)
  const [access, setAccess] = useState(false)
  const [notice, setNotice] = useState('')
  const [trips, setTrips] = useState<Journey[]>([])
  const [loaded, setLoaded] = useState(false)
  const [reminderTarget, setTarget] = useState<string>()
  const [reminderIds, setReminders] = useState<string[]>([])
  const [autoDark, setAutoDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const night = prefs.theme === 'night' || (prefs.theme === 'system' && autoDark)
  const control = useOffline()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  function toast(message: string) {
    setNotice(message)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(''), 4200)
  }
  // The navigation links are usable as soon as the first frame is painted.
  // WKWebView can deliver a hash change before passive effects have run.
  useLayoutEffect(() => {
    function navigate() {
      setPage(route())
      setUrl(location.hash)
      if (route() !== 'today') start(true)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', navigate)
    if (location.hash !== url) navigate()
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    const warning = () =>
      toast('A saved trip could not be opened. Restore it from a backup if needed.')
    window.addEventListener('safar-storage-warning', warning)
    void savedTrips()
      .then((items) => {
        setTrips(items)
        setLoaded(true)
      })
      .catch(() => toast('Device storage unavailable. Download a copy of your trip.'))
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const update = () => setAutoDark(mq.matches)
    mq.addEventListener('change', update)
    return () => {
      mq.removeEventListener('change', update)
      window.removeEventListener('safar-storage-warning', warning)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'night' : 'day'
    if (installed) void import('./mobile/device').then((m) => m.systemTheme(night)).catch(() => {})
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', night ? '#102323' : '#f6f7f4')
  }, [night])
  function apply(v: Prefs) {
    setPrefs(v)
    const saved = keepPrefs(v)
    if (installed) {
      void import('./mobile/device')
        .then((m) => m.storeSettings(JSON.stringify(v)))
        .catch(() => toast('Could not save your device settings.'))
    } else if (!saved) toast('Settings apply only to this session. Storage is unavailable.')
  }
  const go = (dest: Page | `saved/${string}`) => {
    window.location.hash = dest
  }
  const active = trips.find(
    (j) => j.legs.length && firstTime(j.legs) <= Date.now() && lastTime(j.legs) >= Date.now(),
  )
  const target =
    page === 'saved' && trips.some((j) => url.split('/')[1] === j.id) ? url.split('/')[1] : 'daily'

  return (
    <>
      <header className="top">
        <div className="wrap header-inner">
          <a className="logo-link" href="#today" aria-label="Safar home">
            <Logo />
          </a>
          <nav className="nav" aria-label="Main navigation">
            {(Object.keys(pages) as Page[]).map((k) => {
              const { icon: Icon, text } = pages[k]
              return (
                <a key={k} href={'#' + k} aria-current={page === k ? 'page' : undefined}>
                  <Icon size={18} />
                  {text}
                </a>
              )
            })}
          </nav>
          <div className="tools">
            {!installed && (
              <a
                className="get-app"
                href="./download.html"
                aria-label="Get app for Android, iPhone and iPad"
              >
                <Download size={16} /> <span>Get app</span>
              </a>
            )}
            <OfflineBadge control={control} onClick={() => setAccess(true)} />
            <i />
            {installed && loaded && (
              <button
                className="icon-btn"
                aria-label="Prayer reminders"
                onClick={() => setTarget(target)}
              >
                {reminderIds.includes(target) ? <BellRing /> : <Bell />}
              </button>
            )}
            <button
              className="icon-btn theme-btn"
              aria-label={night ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => apply({ ...prefs, theme: night ? 'day' : 'night' })}
            >
              {night ? <Sun /> : <Moon />}
            </button>
            <button
              className="icon-btn"
              aria-label="Settings"
              title="Settings"
              onClick={() => openSettings('rules')}
            >
              <Settings2 />
            </button>
          </div>
        </div>
      </header>
      {page === 'today' && (
        <Today
          prefs={prefs}
          onSettings={() => openSettings('rules')}
          onPlace={() => setPlace(true)}
          onPlan={() => go('plan')}
          onTrip={active ? () => go(`saved/${active.id}`) : undefined}
        />
      )}
      <Suspense
        fallback={
          <div className="wrap loading">
            <Wait>Opening Safar</Wait>
          </div>
        }
      >
        {started && (
          <div hidden={page === 'today'}>
            <Trips
              page={page}
              url={url}
              prefs={prefs}
              trips={trips}
              setTrips={setTrips}
              reminderIds={reminderIds}
              openReminders={installed && loaded ? setTarget : undefined}
              onSettings={() => openSettings('rules')}
              toast={toast}
              go={go}
              ready={control.state.ready === true}
            />
          </div>
        )}
        {config && (
          <Settings
            initial={config}
            prefs={prefs}
            onApply={apply}
            onClose={() => openSettings(undefined)}
          />
        )}
        {place && (
          <LocationDialog
            current={prefs.place}
            feet={prefs.feet}
            onClose={() => setPlace(false)}
            onSelect={(v) => apply({ ...prefs, place: v })}
          />
        )}
        {access && <OfflineDialog control={control} onClose={() => setAccess(false)} />}
      </Suspense>
      {installed && loaded && (
        <Suspense fallback={null}>
          <Reminders
            trips={trips}
            prefs={prefs}
            target={reminderTarget}
            toast={toast}
            close={() => setTarget(undefined)}
            onActive={setReminders}
          />
        </Suspense>
      )}
      <footer className="wrap site-footer">
        <span>Calculated on this device</span>
        {!installed && <a href="./download.html">App downloads</a>}
        <a href={installed ? 'https://nabil-2.github.io/safar/about.html' : './about.html'}>
          <CircleHelp size={15} />
          About Safar
        </a>
        <button onClick={() => openSettings('about')}>Privacy & sources</button>
        <button onClick={() => setAccess(true)}>Offline access</button>
        <a href="https://github.com/nabil-2/safar" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  )
}
function render() {
  createRoot(document.getElementById('root')!).render(<App />)
}
if (installed)
  void import('./mobile/device')
    .then((m) => m.initialize())
    .catch(() => {})
    .then(render)
else render()
