import { defineConfig } from '@playwright/test'

const baseURL = process.env.SAFAR_URL || 'http://127.0.0.1:4175/'
export default defineConfig({
  testDir: 'tests/browser',
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 2,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    locale: 'en-GB',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1366, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    colorScheme: 'light',
  },
  webServer: process.env.SAFAR_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4175 --strictPort --bypass-lock',
        url: baseURL,
        reuseExistingServer: false,
      },
})
