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
export interface OfflineState {
  ready?: boolean
  unsupported?: boolean
  loading?: boolean
  count?: number
  total?: number
  bytes?: number
  error?: string
}
type Command = 'status' | 'download' | 'stop' | 'remove' | 'repair'
interface InstallPrompt extends Event {
  prompt: () => Promise<void>
}

export function useOffline() {
  const [state, set] = useState<OfflineState>({})
  const [install, setInstall] = useState<InstallPrompt>()
  function command(type: Command) {
    const sw = navigator.serviceWorker?.controller
    if (!sw) return
    if (type === 'download') set((s) => ({ ...s, loading: true, error: undefined }))
    if (type === 'repair') set({})
    const channel = new MessageChannel()
    channel.port1.onmessage = (e) => set((s) => ({ ...s, ...e.data }))
    sw.postMessage(type, [channel.port2])
  }
  useEffect(() => {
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
      const status = () => command('status')
      navigator.serviceWorker.addEventListener('controllerchange', status)
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then(() => {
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
  const { count = 0, total = 0, bytes = 0, loading, ready, error } = state
  return (
    <Modal
      title="Offline access"
      onClose={onClose}
      subtitle={online ? 'Connected to the internet' : 'Your device is offline'}
    >
      <div className="form-stack">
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
            file for a separate backup. Browser storage can be cleared or reclaimed.
          </p>
          <p>
            Street maps, new driving directions and online flight searches need a connection. Your
            saved itineraries and calculations work without one.
          </p>
        </div>
        {install ? (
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
        {total > 0 && (
          <div className="subpanel stack-sm">
            <h3>
              <HardDrive size={17} /> Flight history
            </h3>
            <p>
              The optional offline collection contains 190,185 flights from 16–22 Dec 2026. Other
              dates can use those paths as estimates.
            </p>
            <progress value={count} max={total} />
            <small>
              {count === total ? 'All tracks downloaded' : count + ' of ' + total + ' files stored'}{' '}
              · {(bytes / 1e6).toFixed(1)} MB total
            </small>
            <div className="btns">
              {loading ? (
                <button className="secondary" onClick={() => command('stop')}>
                  Pause download
                </button>
              ) : (
                count < total && (
                  <button
                    className="primary"
                    disabled={!online}
                    onClick={() => command('download')}
                  >
                    <Download size={15} />
                    {count ? 'Resume' : 'Download all tracks'}
                  </button>
                )
              )}
              {!!count && !loading && (
                <button className="text-btn" onClick={() => command('remove')}>
                  Clear cached tracks
                </button>
              )}
            </div>
            <small>Saved trips are stored separately and stay on this device.</small>
          </div>
        )}
        {error && <Notice kind="bad">{error}</Notice>}
      </div>
    </Modal>
  )
}
