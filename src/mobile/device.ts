import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Preferences } from '@capacitor/preferences'
import { android, platform } from './platform'

const settingsKey = 'safar.settings.v1'

export async function initialize() {
  document.documentElement.dataset.device = platform
  try {
    const { value } = await Preferences.get({ key: settingsKey })
    if (value) localStorage.setItem(settingsKey, value)
  } catch {
    // The local WebView copy is usable even if platform settings cannot be read.
  }
  if (android) {
    await App.addListener('backButton', () => {
      const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1)
      if (dialog) {
        dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
        return
      }
      const hash = window.location.hash
      if (hash.startsWith('#saved/')) window.location.hash = 'saved'
      else if (hash.startsWith('#plan/')) window.location.hash = 'plan'
      else if (hash && hash !== '#today') window.location.hash = 'today'
      else void App.minimizeApp()
    })
  }
  void import('./documents').then((m) => m.cleanExports()).catch(() => {})
}

export function storeSettings(value: string) {
  return Preferences.set({ key: settingsKey, value })
}

export function systemTheme(night: boolean) {
  return SystemBars.setStyle({ style: night ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
}

export async function position() {
  const { Geolocation } = await import('@capacitor/geolocation')
  try {
    return await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      maximumAge: 60000,
      timeout: 14000,
    })
  } catch {
    throw new Error(
      'Could not get a location. Check Location Services and Safar’s permission, or enter coordinates.',
    )
  }
}

export async function confirmSave() {
  const { Haptics, NotificationType } = await import('@capacitor/haptics')
  await Haptics.notification({ type: NotificationType.Success })
}
