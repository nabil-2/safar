// The native bridge exists before our first script runs. Keep its plugins out of
// the standalone HTML calculator and the browser's startup path.
const bridge = (
  globalThis as typeof globalThis & {
    Capacitor?: typeof import('@capacitor/core').Capacitor
  }
).Capacitor
export const platform = bridge?.getPlatform?.() ?? 'web'
export const installed = platform === 'android' || platform === 'ios'
export const android = platform === 'android'
