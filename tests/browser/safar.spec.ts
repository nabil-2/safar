import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const tab = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true })
const today = async (page: Page) => {
  await page.goto('./')
  await expect(page.locator('.offline-badge.is-ready')).toBeVisible({ timeout: 40000 })
}
async function setPlace(page: Page, label: string, value: string) {
  await field(page, label).fill(value)
  await expect(page.locator('.suggestions .focus').first()).toBeVisible()
  await field(page, label).press('Enter')
}
async function flight(page: Page, flight: string, date: string, match: string) {
  await field(page, 'Departure date').fill(date)
  await field(page, 'Flight number').fill(flight)
  await button(page, 'Find flight').click()
  await page.locator('.result').filter({ hasText: match }).first().click()
}
async function computed(page: Page) {
  await button(page, 'See prayer times').click()
  await expect(page.locator('.timeline')).toBeVisible()
}
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page)?.push(e.message))
})
test.afterEach(async ({ page }) => expect(errors.get(page)).toEqual([]))

test('observer height, latitude, time, custom method and theme persist offline', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await field(page, 'Choose prayer date').fill('2026-03-21')
  const sunrise = page.locator('.time-row').filter({ hasText: 'Sunrise' }).locator('strong')
  const regular = await sunrise.innerText()
  await page.locator('.location-btn').click()
  await page
    .getByLabel('Height above ground', { exact: false })
    .filter({ visible: true })
    .last()
    .fill('11000')
  await button(page, 'Use location').click()
  await expect(page.locator('.hero-meta')).toContainText('11,034 m')
  await expect(sunrise).not.toHaveText(regular)
  await page.locator('.location-btn').click()
  await button(page, 'Coordinates').click()
  await page.getByLabel('Latitude', { exact: false }).last().fill('-90')
  await button(page, 'Use location').click()
  await field(page, 'Choose prayer date').fill('2026-12-21')
  await page.getByRole('banner').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('School (madhhab)').selectOption('hanafi')
  await expect(page.getByLabel('Asr shadow length')).toHaveValue('two')
  await page.getByLabel('Short nights and missing twilight').selectOption('none')
  await button(page, 'Display').click()
  await page.getByText('12-hour clock').click()
  await button(page, 'Apply settings').click()
  await expect(sunrise).toHaveText('—')
  await button(page, 'Switch to dark mode').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await expect(page.locator('.location-btn')).toContainText('90')
  await expect(page.locator('.method-card')).toContainText('Hanafi')
  await button(page, 'Show all times').click()
  await expect(page.locator('.time-row')).toHaveCount(23)
  await noOverflow(page)
})

test('flight sequence, layover, route scrubbing, recalculate and offline saved trip', async ({
  page,
  context,
}) => {
  await today(page)
  await tab(page, 'Trip planner').click()
  await flight(page, 'SQ25', '2027-01-21', 'JFK → FRA')
  await expect(page.locator('.evidence')).toContainText('5 flights')
  await button(page, 'Add another leg').click()
  await flight(page, 'SQ25', '2027-01-21', 'FRA → SIN')
  await button(page, 'See prayer times').click()
  await expect(page.getByRole('alert')).toContainText('before the previous arrival')
  await field(page, 'Departure date').last().fill('2027-01-22')
  await computed(page)
  await expect(page.locator('.tl-wait')).toContainText('layover')
  await expect(page.locator('.tl-entry').filter({ hasText: 'Fajr' })).toHaveCount(2)
  await expect(page.locator('.tl-entry').filter({ hasText: 'Asr' })).toHaveCount(1)
  await field(page, 'Timeline time zone').selectOption('utc')
  await page.locator('.tl-entry').filter({ hasText: 'Asr' }).click()
  await expect(page.locator('.tl-detail')).toContainText('Coverage gap')
  await button(page, 'Save offline').click()
  await page.getByLabel('Trip name').fill('Via Frankfurt')
  await button(page, 'Save trip').click()
  await expect(page).toHaveURL(/#saved\//)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Via Frankfurt' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'At point').click()
  const profile = page.getByRole('slider')
  await profile.press('End')
  await expect(page.locator('.point-card')).toContainText('Asia/Singapore')
  await profile.press('Home')
  await expect(page.locator('.point-card')).toContainText('America/New York')
  await expect(page.locator('.point-card')).not.toContainText('Above ground −')
  await page.locator('.profile').click({ position: { x: 165, y: 36 } })
  await expect(page.locator('.point-card')).toContainText('Fajr')
  await expect(page.locator('.trip-map canvas').first()).toBeAttached()
  await noOverflow(page)
  await page.getByRole('banner').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('School (madhhab)').selectOption('hanafi')
  await button(page, 'Apply settings').click()
  await button(page, 'Recalculate with my settings').click()
  await expect(button(page, 'Update trip')).toBeVisible()
  await tab(page, 'Saved trips').click()
  await expect(page.locator('.saved-main')).toHaveCount(1)
  await button(page, 'Delete Via Frankfurt').click()
  await button(page, 'Delete trip').click()
  await expect(page.locator('.saved-card')).toHaveCount(0)
})

test('a recorded track, portable file, data files and backup round trip with no network', async ({
  page,
  context,
}, info) => {
  await today(page)
  await tab(page, 'Trip planner').click()
  await flight(page, 'LH400', '2026-12-21', 'FRA → JFK')
  await expect(page.locator('.plan-controls .chip')).toHaveText('Recorded flight')
  await context.setOffline(true)
  await computed(page)
  await button(page, 'Download').click()
  const formats = ['html', 'json', 'csv', 'track', 'ics']
  for (const [index, ext] of formats.entries()) {
    const download = page.waitForEvent('download')
    await page
      .locator('.export-list button')
      .nth(index < 3 ? index : index + 1)
      .click()
    const file = await download
    const path = info.outputPath('travel.' + ext)
    await file.saveAs(path)
    expect(await file.failure()).toBeNull()
    const text = await readFile(path, 'utf8')
    if (ext === 'csv') expect(text).toContain('display_utc')
    if (ext === 'track') expect(text).toContain('altitude_m')
    if (ext === 'ics') expect(text).toContain('BEGIN:VEVENT')
  }
  await page.locator('.export-list button').filter({ hasText: 'Prayer times by position' }).click()
  const csvDownload = page.waitForEvent('download')
  await button(page, 'Download position CSV').click()
  const csv = await csvDownload
  const body = await readFile(await csv.path(), 'utf8')
  expect(body).toContain('maghrib_utc')
  expect(body.split('\n').length).toBeGreaterThan(30)
  await button(page, 'Close dialog').click()
  await tab(page, 'Saved trips').click()
  await field(page, 'Restore journey').setInputFiles(info.outputPath('travel.json'))
  await expect(page.locator('.timeline')).toBeVisible()
  await expect(page.locator('.result-page h1')).toContainText('FRA → JFK')
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('http')) requests.push(req.url())
  })
  await page.goto(pathToFileURL(info.outputPath('travel.html')).href)
  await expect(page.locator('#day b')).toHaveCount(6)
  await expect(page.locator('#qibla')).toContainText('Qibla')
  await page.locator('.entry').nth(1).click()
  await expect(page.locator('#progress')).not.toHaveText(/^0m /)
  expect(requests).toEqual([])
})

test('roads retain durations, ground height and directions in a saved offline leg', async ({
  page,
  context,
}) => {
  await today(page)
  // Return a known per-edge speed profile without depending on external
  // road services or on how the browser routes service-worker fetch events.
  await page.evaluate(
    (fixture) => {
      const real = window.fetch
      window.fetch = (url, options) =>
        String(url).startsWith('https://routing.openstreetmap.de/')
          ? Promise.resolve(
              new Response(JSON.stringify(fixture), {
                headers: { 'Content-Type': 'application/json' },
              }),
            )
          : real(url, options)
    },
    {
      code: 'Ok',
      routes: [
        {
          distance: 290000,
          duration: 10800,
          geometry: {
            coordinates: [
              [13.405, 52.52],
              [12, 53.01],
              [10, 53.55],
            ],
          },
          legs: [
            {
              summary: 'A 24',
              annotation: { duration: [3600, 7200], distance: [90000, 200000] },
              steps: [
                { maneuver: { type: 'depart' }, distance: 90000, duration: 3600, name: 'Berlin' },
                {
                  maneuver: { type: 'turn', modifier: 'right' },
                  distance: 200000,
                  duration: 7200,
                  name: 'A 24',
                },
              ],
            },
          ],
        },
      ],
    },
  )
  await tab(page, 'Trip planner').click()
  await button(page, 'Drive').click()
  await setPlace(page, 'From', 'Berlin')
  await setPlace(page, 'To', 'Hamburg')
  await button(page, 'Find road route').click()
  await button(page, 'Review route').click()
  await computed(page)
  await button(page, 'Save offline').click()
  await button(page, 'Save trip').click()
  await expect(page).toHaveURL(/#saved\//)
  await context.setOffline(true)
  await page.reload()
  await page.locator('.details-card summary').first().click()
  await page.locator('.steps summary').click()
  await page.locator('.steps button').nth(1).click()
  await expect(page.locator('.rail-controls')).toContainText('1h / 3h')
  await expect(page.locator('.point-card')).toContainText('Above ground 1 m')
})

test('phone route import is local, with exact times and heights', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await today(page)
  await noOverflow(page)
  await context.setOffline(true)
  await button(page, 'Plan a trip').click()
  await button(page, 'Track').click()
  await field(page, 'Import track').setInputFiles({
    name: 'de.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"><time>2026-08-03T08:00:00Z</time><ele>110</ele></trkpt><trkpt lat="53" lon="11.5"><time>2026-08-03T10:00:00Z</time><ele>260</ele></trkpt><trkpt lat="53.5" lon="10"><time>2026-08-03T12:00:00Z</time><ele>12</ele></trkpt></trkseg></trk></gpx>',
    ),
  })
  await button(page, 'Review track').click()
  await noOverflow(page)
  await computed(page)
  await expect(page.locator('.timeline')).toContainText('Dhuhr')
  await button(page, 'At point').click()
  await expect(page.locator('.current-height')).toContainText('110 m')
  await noOverflow(page)
})

test('online searches are optional for a future airport pair', async ({ page, context }) => {
  await today(page)
  await context.setOffline(true)
  await tab(page, 'Trip planner').click()
  await button(page, 'Airports').click()
  await setPlace(page, 'From', 'LHR')
  await setPlace(page, 'To', 'DXB')
  await field(page, 'Departure date').fill('2027-02-02')
  await field(page, 'Takeoff time').fill('10:15')
  await button(page, 'Use modelled flight').click()
  await expect(page.locator('.plan-controls .chip')).toHaveText('Modelled flight')
  await computed(page)
  await expect(page.locator('.timeline')).toContainText('Depart LHR')
  await expect(page.locator('.timeline')).toContainText('Arrive DXB')
})

test('the public introduction uses the same offline solar calculation for its altitude slider', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await page.getByRole('link', { name: 'About Safar' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Prayer times')
  await expect(page.locator('#change')).toContainText('later than')
  const air = await page.locator('#time').innerText()
  await page.getByRole('slider').press('Home')
  await expect(page.locator('#time')).not.toHaveText(air)
  await expect(page.locator('#change')).toContainText('Same minute')
  await page.setViewportSize({ width: 360, height: 800 })
  await noOverflow(page)
  await page.getByRole('banner').getByRole('link', { name: 'Open Safar', exact: true }).click()
  await expect(page.locator('.daily')).toBeVisible()
})
