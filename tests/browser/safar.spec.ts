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

test('Saved trips opens from a tap during the first frame', async ({ page }) => {
  await page.addInitScript(() => {
    const watch = new MutationObserver(() => {
      const link = document.querySelector<HTMLAnchorElement>('nav a[href="#saved"]')
      if (link) {
        watch.disconnect()
        link.click()
      }
    })
    watch.observe(document, { childList: true, subtree: true })
  })
  await page.goto('./')
  await expect(page).toHaveURL(/#saved$/)
  await expect(page.getByRole('heading', { name: 'Saved trips' })).toBeVisible()
  await expect(tab(page, 'Saved trips')).toHaveAttribute('aria-current', 'page')
  await tab(page, 'Today').click()
  await expect(page.locator('.hijri')).toBeVisible()
})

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

test('a clustered prayer marker shows the rounded minute and selects the precise crossing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await today(page)
  const file = await page.request.get('./examples/sq25.json')
  const journey = await file.json()
  const dawn = journey.events.find((event: { key: string }) => event.key === 'fajr')
  const utc = new Date(dawn.display).toISOString().slice(11, 16)
  const exact = new Date(dawn.t).toISOString().slice(11, 19)
  expect(utc).not.toBe(exact.slice(0, 5))
  await tab(page, 'Saved trips').click()
  await field(page, 'Restore journey').setInputFiles({
    name: 'route.json',
    mimeType: 'application/json',
    buffer: await file.body(),
  })
  await expect(page.locator('.timeline')).toBeVisible()
  await field(page, 'Timeline time zone').selectOption('utc')
  const cluster = page.locator('.trip-map .grouped[title^="FRA"]')
  await cluster.click()
  const choice = page.locator('.map-stop-list button').filter({ hasText: 'Fajr' })
  await expect(choice).toContainText(utc + ' UTC')
  await choice.click()
  await expect(page.locator('.tl-entry.selected .tl-time b')).toHaveText(utc)
  await expect(page.locator('.tl-detail')).toContainText('Unrounded time · ' + exact + ' UTC')
  await button(page, 'At point').click()
  await expect(page.locator('.selected-time strong')).toHaveText(utc)
  const selected = Number(await field(page, 'Position along journey').inputValue())
  expect(Math.abs(selected - dawn.t)).toBeLessThan(5)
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
  await page
    .locator('.route-actions')
    .getByRole('button', { name: /Next on route · Fajr/ })
    .click()
  await expect(page.locator('.tl-entry.selected')).toContainText('Fajr')
  await expect(page.locator('.route-actions')).toContainText('Next on route · Sunrise')
  await page.locator('.nearby-times summary').click()
  await expect(page.locator('.nearby-stop').first()).toContainText('JFK')
  await expect(page.locator('.nearby-stop').last()).toContainText('SIN')
  const localClocks = await page.locator('.nearby-times').innerText()
  await field(page, 'Timeline time zone').selectOption('utc')
  expect(await page.locator('.nearby-times').innerText()).toEqual(localClocks)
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
  const formats = ['html', 'json', 'csv', 'track', 'ics', 'gpx']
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
    if (ext === 'gpx') {
      expect(text).toContain('<safar:gap>1</safar:gap>')
      expect(text).toContain('<wpt lat=')
      expect(text).toContain('<type>Prayer start</type>')
    }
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
  const crossings = page.locator('.tl-entry:not(.endpoint)')
  const times = await crossings.locator('.tl-time').allInnerTexts()
  await button(page, 'New trip').click()
  await button(page, 'Track').click()
  await field(page, 'Import track').setInputFiles(info.outputPath('travel.gpx'))
  await button(page, 'Review track').click()
  await computed(page)
  expect(await crossings.locator('.tl-time').allInnerTexts()).toEqual(times)
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('http')) requests.push(req.url())
  })
  await page.goto(pathToFileURL(info.outputPath('travel.html')).href)
  await expect(page.locator('#day b')).toHaveCount(6)
  await expect(page.locator('#nearby .entry')).toHaveCount(2)
  await expect(page.locator('#nearby')).toContainText('before departure')
  await expect(page.locator('#nearby')).toContainText('after arrival')
  await expect(page.locator('#nearby')).toContainText('FRA')
  await expect(page.locator('#nearby')).toContainText('JFK')
  await expect(page.locator('#qibla')).toContainText('Qibla')
  await page.locator('#next').click()
  await expect(page.locator('#progress')).not.toHaveText(/^0m /)
  await page.locator('.entry').nth(1).click()
  await expect(page.locator('#progress')).not.toHaveText(/^0m /)
  expect(requests).toEqual([])
})

test('roads retain durations, ground height and directions in a saved offline leg', async ({
  page,
  context,
}, info) => {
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
  await expect(page.locator('.planned-step')).toContainText('Turn right onto A 24')
  await button(page, 'Previous road step').click()
  await expect(page.locator('.planned-step')).toContainText('Depart onto Berlin')
  await button(page, 'Next road step').click()
  await expect(page.locator('.rail-controls')).toContainText('1h / 3h')
  await button(page, 'Download').click()
  await expect(page.locator('.print-drive')).toHaveCount(0)
  await page.getByRole('switch', { name: /Print driving directions/ }).check()
  await expect(page.locator('.print-drive')).toContainText('Turn right onto A 24')
  const download = page.waitForEvent('download')
  await page.locator('.export-list button').first().click()
  const path = info.outputPath('drive.html')
  await (await download).saveAs(path)
  await page.goto(pathToFileURL(path).href)
  await page.locator('.drive summary').click()
  await page.locator('.drive .entry').nth(1).click()
  await expect(page.locator('#step')).toContainText('Turn right onto A 24')
  await expect(page.locator('#progress')).toContainText('1h of 3h')
})

test('a late short trip shows prayer starts on both sides of local midnight offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 715 })
  await today(page)
  await context.setOffline(true)
  await button(page, 'Plan a trip').click()
  await button(page, 'Track').click()
  await field(page, 'Import track').setInputFiles({
    name: 'night.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'time_utc,lat,lon,altitude_m\n2026-03-20T22:40Z,50.03,8.56,111\n2026-03-20T23:20Z,50.07,8.56,115\n',
    ),
  })
  await button(page, 'Review track').click()
  await computed(page)
  await expect(page.locator('.timeline-rows .tl-entry')).toHaveCount(2)
  const stops = page.locator('.nearby-stop')
  await expect(stops.first()).toBeVisible()
  await expect(stops.first()).toContainText('Isha')
  await expect(stops.first()).toContainText('20 Mar')
  await expect(stops.last()).toContainText('Fajr')
  await expect(stops.last()).toContainText('21 Mar')
  await noOverflow(page)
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
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 53, longitude: 11.5, accuracy: 8 })
  await button(page, 'Find nearest point on route').click()
  await expect(page.locator('.point-card')).toContainText('Nearest planned point · 0 m')
  await expect(page.locator('.current-height')).toContainText('260 m')
  await expect(page.locator('.result-page .compass-card')).toContainText('of travel')
  await page.locator('.result-page .compass-card').click()
  await expect(page.getByRole('dialog')).toContainText('planned course')
  await button(page, 'Close dialog').click()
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

test('the offline sample links prayer rows and flight positions on a phone', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await page.setViewportSize({ width: 320, height: 820 })
  await page.goto('./about.html#sample')
  await noOverflow(page)
  await page.getByRole('link', { name: /Open sample trip/ }).click()
  await expect(page.locator('#day b')).toHaveCount(6)
  await expect(page.locator('#comparisons details')).toHaveCount(2)
  await expect(page.locator('#events [data-name="Fajr"]')).toHaveCount(2)
  const slider = page.locator('#at')
  await slider.press('Home')
  await page.locator('#next').click()
  await expect(page.locator('#focus')).toContainText('Fajr · 06:19 UTC')
  await expect(page.locator('#position')).toContainText('JFK → FRA')
  await expect(page.locator('#height')).toContainText('above ground')
  const pin = page.locator('#pin')
  const first = await pin.getAttribute('style')
  await page.locator('#events [data-name="Fajr"]').last().click()
  await expect(page.locator('#focus')).toContainText('Fajr · 21:55 UTC')
  await expect(page.locator('#position')).toContainText('FRA → SIN')
  expect(await pin.getAttribute('style')).not.toEqual(first)
  await page.locator('#back').click()
  await expect(page.locator('#events [aria-current]')).toBeFocused()
  await page.locator('#events [data-name="Depart FRA"]').click()
  await expect(page.locator('#position')).toContainText('FRA → SIN')
  await slider.press('ArrowLeft')
  await expect(page.locator('#position')).toContainText('Layover in FRA')
  const box = (await page.locator('#map').boundingBox())!
  await page
    .locator('#map')
    .click({ position: { x: (541 * box.width) / 1400, y: (68 * box.height) / 500 } })
  await expect(page.locator('#focus')).toContainText('Fajr · 06:19 UTC')
  await noOverflow(page)
})

test('a dark phone prints the full map, both clocks and an optional expanded schedule offline', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await page.setViewportSize({ width: 390, height: 844 })
  const json = await page.evaluate(() => fetch('./examples/sq25.json').then((res) => res.text()))
  await tab(page, 'Saved trips').click()
  await field(page, 'Restore journey').setInputFiles({
    name: 'sq25.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  })
  await expect(page.locator('.timeline')).toBeVisible()
  await button(page, 'Switch to dark mode').click()
  await field(page, 'Timeline time zone').selectOption('arrival')
  const paper = page.locator('.print-itinerary')
  await expect(paper).toBeHidden()
  await expect(paper.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.trip-map')).toBeHidden()
  await expect(paper).toBeVisible()
  await expect(paper.locator('img')).toHaveJSProperty('naturalWidth', 1400)
  await expect(paper.locator('thead')).toContainText('Asia/Singapore')
  await expect(paper.locator('tbody tr')).toHaveCount(11)
  await expect(paper.locator('tbody tr').nth(1)).toContainText('14:19')
  await expect(paper.locator('tbody tr').nth(1)).toContainText('06:19')
  await expect(paper.locator('tbody tr').last()).toContainText('Arrive SIN')
  await expect(paper.locator('.print-stops')).toContainText('after arrival')
  await noOverflow(page)
  await page.emulateMedia({ media: 'screen' })
  await button(page, 'Show all crossings').click()
  await expect(paper.locator('tbody tr')).toHaveCount(33)
})

test('historical timing lookups are cached separately from path observations', async ({
  page,
  context,
}) => {
  await today(page)
  // Simulate an archive outage without blocking same-origin history or the service worker.
  await page.evaluate(() => {
    const real = window.fetch
    window.fetch = (url, options) =>
      String(url).startsWith('https://adsb.aero/')
        ? Promise.reject(new Error('Archive not reachable'))
        : real(url, options)
  })
  await tab(page, 'Trip planner').click()
  await flight(page, 'LH401', '2024-08-03', 'JFK → FRA')
  await expect(page.locator('.plan-controls .chip')).not.toHaveText('Recorded flight')
  await expect(page.locator('.plan-controls')).toContainText(
    'Observed endpoint times for this date',
  )
  await expect(page.locator('.plan-controls')).toContainText('LH401 · Flight · Lufthansa')
  await expect(field(page, 'Departure time')).toHaveValue('17:10')
  await expect(field(page, 'Arrival time')).toHaveValue('05:38')
  await expect(field(page, 'Arrival date')).toHaveValue('2024-08-04')
  const buckets = await page.evaluate(async () => {
    const stores = await caches.keys()
    return (await (await caches.open(stores.find((x) => x.includes('-times-'))!)).keys()).length
  })
  expect(buckets).toEqual(1)
  await context.setOffline(true)
  await page.reload()
  await flight(page, 'LH401', '2027-07-14', 'JFK → FRA')
  await expect(page.locator('.plan-controls')).toContainText('Same season')
  await expect(page.locator('.plan-controls')).toContainText('Half of the past departures')
  await expect(field(page, 'Departure date').filter({ visible: true })).toHaveValue('2027-07-14')
  await computed(page)
  await expect(page.locator('.timeline')).toContainText('Arrive FRA')
})

test('an undated route hint can prefill both airports without promising a flight', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await tab(page, 'Trip planner').click()
  await field(page, 'Departure date').fill('2027-02-02')
  await field(page, 'Flight number').fill('BA117')
  await button(page, 'Find flight').click()
  await expect(page.locator('.plan-controls')).toContainText('Possible routes · dates unconfirmed')
  await page.getByRole('button', { name: /LHR → JFK.+Use these airports/ }).click()
  await field(page, 'Takeoff time').fill('10:30')
  await button(page, 'Use modelled flight').click()
  await expect(page.locator('.plan-controls .chip')).toHaveText('Modelled flight')
  await expect(field(page, 'Flight label')).toHaveValue('BA117')
  await expect(field(page, 'Departure date').filter({ visible: true })).toHaveValue('2027-02-02')
})

test('a ticket with a different callsign can borrow a comparable path offline', async ({
  page,
  context,
}) => {
  await today(page)
  await tab(page, 'Trip planner').click()
  await button(page, 'Airports').click()
  await setPlace(page, 'From', 'LHR')
  await setPlace(page, 'To', 'JFK')
  await field(page, 'Departure date').fill('2027-01-21')
  await button(page, 'Find similar flights').click()
  await expect(page.locator('.result').first()).toBeVisible()
  await context.setOffline(true)
  await button(page, 'Flight number').click()
  await field(page, 'Flight number').fill('BA117')
  await button(page, 'Find flight').click()
  await button(page, 'Compare flights on LHR → JFK').click()
  const example = page.locator('.result').first()
  await expect(example).toContainText('Same airline')
  const call = await example.locator('strong').innerText()
  await example.click()
  await expect(field(page, 'Flight label')).toHaveValue('BA117')
  await expect(page.locator('.plan-controls .chip')).toHaveText('Estimated flight')
  await expect(page.locator('.leg-info')).toContainText('A match to BA117 is unconfirmed')
  await expect(page.locator('.leg-info')).toContainText(call)
  await computed(page)
  await expect(page.locator('.timeline')).toContainText('BA117')
})

test('Multi-city connects duplicate flight numbers in local-date order and checks transfers', async ({
  page,
  context,
}) => {
  await today(page)
  await tab(page, 'Trip planner').click()
  await page.setViewportSize({ width: 360, height: 800 })
  await button(page, 'Multi-city').click()
  await field(page, 'Flight 1 departure date').fill('2027-01-21')
  await button(page, 'Try SQ25 via FRA').click()
  await button(page, 'Add flight').click()
  await expect(field(page, 'Flight 3 departure date')).toHaveValue('2027-01-22')
  await button(page, 'Remove flight 3').click()
  await field(page, 'Flight 2 departure date').fill('2027-01-21')
  await button(page, 'Find flights').click()
  await expect(page.getByRole('alert')).toContainText('before the previous arrival')
  await expect(button(page, 'Add flights to trip')).toBeDisabled()
  await context.setOffline(true)
  await field(page, 'Flight 2 departure date').fill('2027-01-22')
  await button(page, 'Find flights').click()
  await expect(button(page, 'Add flights to trip')).toBeEnabled()
  await expect(page.locator('.sequence-row .pause')).toContainText('in FRA')
  await expect(page.locator('.sequence-row').first().locator('option:checked')).toContainText(
    'JFK → FRA',
  )
  await expect(page.locator('.sequence-row').last().locator('option:checked')).toContainText(
    'FRA → SIN',
  )
  await noOverflow(page)
  await button(page, 'Add flights to trip').click()
  await expect(page.locator('.leg-edit')).toHaveCount(2)
  await computed(page)
  await expect(page.locator('.timeline')).toContainText('Depart JFK')
  await expect(page.locator('.timeline')).toContainText('Arrive SIN')
  await expect(page.locator('.tl-wait')).toHaveCount(1)
  await noOverflow(page)
})

test('adding a bus after a flight keeps the whole trip in the timeline', async ({
  page,
  context,
}) => {
  await today(page)
  await tab(page, 'Trip planner').click()
  await flight(page, 'SQ25', '2027-01-22', 'FRA → SIN')
  await button(page, 'Add another leg').click()
  await expect(button(page, 'See prayer times')).toHaveCount(0)
  await button(page, 'Cancel new leg').click()
  await expect(button(page, 'See prayer times')).toBeVisible()
  await button(page, 'Add another leg').click()
  await context.setOffline(true)
  await button(page, 'Bus').click()
  await expect(page.locator('.plan-controls')).toContainText('Offline')
  await setPlace(page, 'To', 'Singapore')
  await expect(field(page, 'Departure date')).toHaveValue('2027-01-23')
  await field(page, 'Departure time').fill('07:05')
  await field(page, 'Arrival time').fill('07:40')
  await expect(button(page, 'See prayer times')).toHaveCount(0)
  await button(page, 'Review route').click()
  await computed(page)
  await field(page, 'Timeline time zone').selectOption('local')
  const timeline = page.locator('.timeline')
  await expect(timeline).toContainText('Arrive SIN')
  await expect(timeline).toContainText('56m layover')
  await expect(timeline).toContainText('Depart SIN')
  await expect(timeline).toContainText('Arrive Singapore')
  await expect(timeline.locator('.tl-entry').last()).toContainText('07:40')
  await expect(timeline.locator('.tl-entry').filter({ hasText: 'Sunrise' })).toContainText('07:1')
})

test('Multi-city accepts missing clocks and keeps the original offline trip after a delay', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await tab(page, 'Trip planner').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Multi-city').click()
  await field(page, 'Flight 1 departure date').fill('2027-01-21')
  await field(page, 'Flight 1 number').fill('BA117')
  await field(page, 'Flight 2 number').fill('LH401')
  await button(page, 'Find flights').click()
  for (const [label, time, end] of [
    ['BA117', '08:10', '13:25'],
    ['LH401', '15:20', '06:55'],
  ]) {
    await expect(page.getByRole('dialog')).toContainText('Enter details for ' + label)
    await field(page, 'Takeoff time').fill(time)
    await field(page, 'Landing time').fill(end)
    await button(page, 'Use these details').click()
  }
  await expect(page.locator('.sequence-row .pause')).toContainText('1h 55m in JFK')
  await button(page, 'Edit flight 2 times').click()
  await page.getByRole('dialog').getByLabel('Departure time', { exact: true }).fill('15:25')
  await button(page, 'Update leg').click()
  await expect(page.locator('.sequence-row .pause')).toContainText('2h in JFK')
  await button(page, 'Add flights to trip').click()
  await computed(page)
  await button(page, 'Save offline').click()
  await page.getByLabel('Trip name').fill('Via JFK')
  await button(page, 'Save trip').click()
  await expect(page.locator('.saved-button')).toBeVisible()
  await page.reload()
  const original = await page.locator('.timeline').innerText()
  await button(page, 'Adjust times').click()
  for (let i = 0; i < 3; i++) await button(page, '+60 min').click()
  await expect(button(page, 'Recalculate trip')).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText('next leg would depart before you arrive')
  await page.getByText('Move later legs too', { exact: true }).click()
  await button(page, 'Recalculate trip').click()
  await expect(button(page, 'Update trip')).toBeVisible()
  await expect(page.locator('.tl-entry').first()).toContainText('11:10')
  await expect(page.locator('.tl-wait')).toContainText('2h layover')
  await noOverflow(page)
  await tab(page, 'Saved trips').click()
  await page.getByText('Via JFK', { exact: true }).click()
  expect(await page.locator('.timeline').innerText()).toEqual(original)
})

test('offline polar maps distinguish the ice sheet from the Arctic Ocean and project taps back to coordinates', async ({
  page,
  context,
}) => {
  await today(page)
  await context.setOffline(true)
  await page.locator('.location-btn').click()
  for (const side of ['North', 'South']) {
    await button(page, 'Coordinates').click()
    const field = page.getByLabel('Latitude', { exact: false }).last()
    await field.fill(side === 'North' ? '90' : '-90')
    await field.press('Tab')
    await button(page, 'Map pin').click()
    await expect(page.locator('.small-map .polar-label')).toContainText(side)
    await expect(page.locator('.small-map .leaflet-tile-loaded').first()).toBeVisible()
    // Look just off the pole, away from grid lines and the HTML pin. Samples
    // are taken from the underlying basemap in the light palette.
    const host = page.locator('.small-map .leaflet-host')
    const water = await host.evaluate((node) => {
      const bounds = node.getBoundingClientRect()
      const x = bounds.left + bounds.width / 2 + 35,
        y = bounds.top + bounds.height / 2 + 14
      for (const tile of node.querySelectorAll<HTMLCanvasElement>('canvas.leaflet-tile-loaded')) {
        const box = tile.getBoundingClientRect()
        if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue
        const [r, , b] = tile
          .getContext('2d')!
          .getImageData(
            ((x - box.left) * tile.width) / box.width,
            ((y - box.top) * tile.height) / box.height,
            1,
            1,
          ).data
        return b > r
      }
      return null
    })
    expect(water).toBe(side === 'North')
    await host.click({ position: { x: 147, y: 95 } })
    await expect(page.locator('.site-readout')).toContainText(
      side === 'North' ? /8[4567]\.\d+°N/ : /8[4567]\.\d+°S/,
    )
  }
})

test('flown paths can be compared after an offline restart and in the standalone file', async ({
  page,
  context,
}, info) => {
  test.setTimeout(110000)
  await today(page)
  await tab(page, 'Trip planner').click()
  await page.setViewportSize({ width: 360, height: 800 })
  await button(page, 'Multi-city').click()
  await field(page, 'Flight 1 departure date').fill('2027-01-21')
  await button(page, 'Try SQ25 via FRA').click()
  await button(page, 'Find flights').click()
  await button(page, 'Add flights to trip').click()
  await computed(page)
  await button(page, 'Save offline').click()
  await button(page, 'Save trip').click()
  await expect(page).toHaveURL(/#saved\//)
  await context.setOffline(true)
  await page.reload()
  const plan = await page.locator('.timeline').innerText()
  await button(page, 'Compare paths').click()
  const table = page.locator('.path-comparison table')
  await expect(table).toContainText('5 of 5 paths', { timeout: 25000 })
  const first = await table.innerText()
  await expect(table).toContainText('01:18 +1d – 01:20 +1d')
  await field(page, 'Highlight a path').selectOption('2')
  await expect(table).toContainText('Selected')
  await field(page, 'Flight to compare').selectOption('1')
  await expect(table).toContainText('7 of 7 paths', { timeout: 25000 })
  await expect(table).toContainText('Maghrib')
  await noOverflow(page)
  const download = page.waitForEvent('download')
  await button(page, 'Download comparison CSV').click()
  const file = await download
  const body = await readFile(await file.path(), 'utf8')
  expect(body).toContain('recorded_date')
  expect(body).toContain('"FRA","SIN"')
  expect(body).toContain('Maghrib')
  await button(page, 'Close dialog').click()
  expect(await page.locator('.timeline').innerText()).toEqual(plan)
  await button(page, 'Download').click()
  const html = page.waitForEvent('download')
  await page.locator('.export-list button').first().click()
  const dest = info.outputPath('comparison.html')
  await (await html).saveAs(dest)
  await page.goto(pathToFileURL(dest).href)
  await page.locator('#comparisons summary').first().click()
  const portable = page.locator('#comparisons table').first()
  await expect(portable).toBeVisible({ timeout: 25000 })
  expect((await portable.innerText()).replace(/\s/g, '')).toEqual(first.replace(/\s/g, ''))
})
