import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.nabil2.safar',
  appName: 'Safar',
  webDir: 'dist',
  backgroundColor: '#f6f7f4',
  loggingBehavior: 'debug',
  android: {
    allowMixedContent: false,
    minWebViewVersion: 105,
    initialFocus: false,
  },
  ios: { contentInset: 'never', allowsLinkPreview: false },
  plugins: {
    SystemBars: { style: 'LIGHT' },
    LocalNotifications: { smallIcon: 'ic_prayer', iconColor: '#095b51' },
    Preferences: { group: 'Safar' },
  },
}

export default config
