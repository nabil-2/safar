import { useState, useEffect } from 'react'
import {
  CheckCircle2,
  CloudOff,
  Download,
  HardDrive,
  LoaderCircle,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { Modal, Notice, useOnline, Wait } from './common'
import { installed } from '../mobile/platform'
export interface OfflineState {
  ready?: boolean
  unsupported?: boolean
  loading?: '' | 'download' | 'download-times'
  count?: number
  total?: number
  bytes?: number
  timingCount?: number
  timingTotal?: number
  timingBytes?: number
  error?: string
}
type Command =
  'status' | 'download' | 'stop' | 'remove' | 'repair' | 'download-times' | 'remove-times'
interface InstallPrompt extends Event {
  prompt: () => Promise<void>
}

export function useOffline() {
  const [state, set] = useState<OfflineState>(installed ? { ready: true } : {})
  const [install, setInstall] = useState<InstallPrompt>()
  const [update, setUpdate] = useState<ServiceWorker>()
  function command(type: Command) {
    if (installed) return
    const sw = navigator.serviceWorker?.controller
    if (!sw) return
    if (type === 'download' || type === 'download-times')
      set((s) => ({ ...s, loading: type, error: undefined }))
    if (type === 'repair') set({})
    const channel = new MessageChannel()
    channel.port1.onmessage = (e) => set((s) => ({ ...s, ...e.data }))
    sw.postMessage(type, [channel.port2])
  }
  useEffect(() => {
    if (installed) return
    const capture = (ev: Event) => {
      ev.preventDefault()
      setInstall(ev as InstallPrompt)
    }
    const finished = () => setInstall(undefined)
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', finished)
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) {
      set({ ready: false, unsupported: true })
    } else {
      let registration: ServiceWorkerRegistration | undefined
      let active = true
      const detect = () => {
        const worker = registration?.installing ?? registration?.waiting
        if (!worker) return
        const change = () => {
          if (!active) return
          if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdate(worker)
          if (worker.state === 'activated' || worker.state === 'redundant') {
            setUpdate(undefined)
            worker.removeEventListener('statechange', change)
          }
        }
        worker.addEventListener('statechange', change)
        change()
      }
      const status = () => command('status')
      navigator.serviceWorker.addEventListener('controllerchange', status)
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((r) => {
          if (!active) return
          registration = r
          r.addEventListener('updatefound', detect)
          detect()
          void navigator.serviceWorker.ready.then(status)
        })
        .catch(() => {
          if (!navigator.serviceWorker.controller)
            set({
              ready: false,
              error: 'Installation failed. Open this site using HTTPS with storage enabled.',
            })
        })
      const check = setTimeout(() => {
        if (!navigator.serviceWorker.controller)
          set({
            ready: false,
            error: 'Waiting for the offline app. Reconnect and reload if this continues.',
          })
      }, 55000)
      status()
      return () => {
        active = false
        registration?.removeEventListener('updatefound', detect)
        clearTimeout(check)
        navigator.serviceWorker.removeEventListener('controllerchange', status)
        window.removeEventListener('beforeinstallprompt', capture)
        window.removeEventListener('appinstalled', finished)
      }
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', finished)
    }
  }, [])
  return {
    state,
    command,
    update: update
      ? () => {
          if (update.state !== 'installed') return
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
            once: true,
          })
          update.postMessage('activate')
        }
      : undefined,
    install: install
      ? () => {
          void install.prompt()
          setInstall(undefined)
        }
      : undefined,
  }
}
type Control = ReturnType<typeof useOffline>
export function OfflineBadge({ control, onClick }: { control: Control; onClick: () => void }) {
  const online = useOnline()
  const { ready, loading, unsupported } = control.state
  const Icon = loading
    ? LoaderCircle
    : !online
      ? WifiOff
      : ready
        ? CheckCircle2
        : unsupported
          ? Wifi
          : CloudOff
  const status = loading
    ? 'Downloading'
    : control.update
      ? 'Update ready'
      : !online
        ? 'Offline'
        : ready
          ? 'Offline ready'
          : unsupported
            ? 'Online'
            : ready === false
              ? 'Offline setup'
              : 'Preparing offline'
  return (
    <button
      className={'offline-badge' + (ready ? ' is-ready' : '')}
      onClick={onClick}
      aria-label={'Offline access · ' + status}
      title={status}
    >
      <Icon className={loading ? 'spin' : ''} size={16} />
      <span>{status}</span>
    </button>
  )
}
export function OfflineDialog({ control, onClose }: { control: Control; onClose: () => void }) {
  const online = useOnline()
  const { state, command, install } = control
  useEffect(() => {
    command('status')
  }, [])
  const { loading, ready, error } = state
  const packs = [
    {
      title: 'Flight tracks',
      name: 'tracks',
      description:
        '417,660 flights with positions and altitudes from 13–19 July and 16–22 Dec 2026. Other dates can use those paths as estimates.',
      download: 'download',
      clear: 'remove',
      count: state.count ?? 0,
      total: state.total ?? 0,
      bytes: state.bytes ?? 0,
    },
    {
      title: 'Flight times',
      name: 'times',
      description:
        'Historical departures and durations from Jan 2024 to Sep 2026. Adds seasonal estimates, including overnight services.',
      download: 'download-times',
      clear: 'remove-times',
      count: state.timingCount ?? 0,
      total: state.timingTotal ?? 0,
      bytes: state.timingBytes ?? 0,
    },
  ] as const
  return (
    <Modal
      title="Offline access"
      onClose={onClose}
      subtitle={online ? 'Connected to the internet' : 'Your device is offline'}
    >
      <div className="form-stack">
        {!installed && (
          <a className="subpanel app-link" href="./download.html">
            <Download size={21} />
            <span>
              <strong>Download the mobile app</strong>
              <small>Android APK · iPhone and iPad IPA</small>
            </span>
          </a>
        )}
        {control.update && (
          <div className="subpanel stack-sm">
            <h3>A Safar update is ready</h3>
            <p>
              Save your trip before reloading. The update also takes effect when you close all Safar
              tabs.
            </p>
            <button
              type="button"
              className="secondary"
              disabled={!!loading}
              onClick={control.update}
            >
              Update and reload
            </button>
          </div>
        )}
        {ready ? (
          <Notice kind="good">
            The calculator, map overview, airport and city indexes, and global terrain are stored on
            this device.
          </Notice>
        ) : state.unsupported ? (
          <Notice>Offline installation requires a supported browser on the published site.</Notice>
        ) : ready === false ? (
          <Notice kind="bad">
            Some required files are missing. Reconnect to finish the download.
          </Notice>
        ) : (
          <Wait>Preparing the offline calculator…</Wait>
        )}
        <div className="prose">
          <h3>Before you leave</h3>
          <p>
            Save your trip to keep the route, heights and prayer times together. Download a travel
            file for a separate backup.{' '}
            {installed
              ? 'Uninstalling Safar removes your saved trips.'
              : 'Browser storage can be cleared or reclaimed.'}
          </p>
          <p>
            Street maps, new driving directions and online flight searches need a connection. Your
            saved itineraries and calculations work without one.
          </p>
        </div>
        {installed ? (
          <div className="subpanel stack-sm">
            <h3>
              <HardDrive size={17} /> Included in this app
            </h3>
            <p>
              All 417,660 flight tracks and 21.3 million historical flight timings are on this
              device. No extra download is needed.
            </p>
            <small>
              Track coverage spans 13–19 July and 16–22 December 2026. Other dates may use
              estimates. Check your itinerary before travelling.
            </small>
          </div>
        ) : install ? (
          <button className="primary" onClick={install}>
            <Download size={17} />
            Install Safar
          </button>
        ) : (
          <p className="hint">
            To install, use your browser’s Install option or Share → Add to Home Screen on iPhone or
            iPad.
          </p>
        )}
        {ready === false && !state.unsupported && (
          <button
            className="secondary"
            disabled={!online}
            onClick={() =>
              navigator.serviceWorker.controller ? command('repair') : location.reload()
            }
          >
            Retry setup
          </button>
        )}
        {!!state.total && (
          <p className="hint">
            Both collections are optional. Searches download only the files they need. Each saved
            trip includes its own route and times.
          </p>
        )}
        {packs.map(
          ({ count, total, bytes, download, name, title, description, clear }) =>
            total > 0 && (
              <div key={name} className="subpanel stack-sm">
                <h3>
                  <HardDrive size={17} /> {title}
                </h3>
                <p>{description}</p>
                <progress aria-label={title} value={count} max={total} />
                <small>
                  {count === total
                    ? 'All ' + name + ' downloaded'
                    : count + ' of ' + total + ' files stored'}{' '}
                  · {(bytes / 1e6).toFixed(1)} MB total
                </small>
                <div className="btns">
                  {loading === download ? (
                    <button className="secondary" onClick={() => command('stop')}>
                      Pause download
                    </button>
                  ) : (
                    count < total && (
                      <button
                        className="primary"
                        disabled={!online || !!loading}
                        onClick={() => command(download)}
                      >
                        <Download size={15} />
                        {count ? 'Resume ' + name : 'Download all ' + name}
                      </button>
                    )
                  )}
                  {!!count && !loading && (
                    <button className="text-btn" onClick={() => command(clear)}>
                      Clear cached {name}
                    </button>
                  )}
                </div>
                <small>Saved trips are stored separately and stay on this device.</small>
              </div>
            ),
        )}
        {error && <Notice kind="bad">{error}</Notice>}
      </div>
    </Modal>
  )
}
