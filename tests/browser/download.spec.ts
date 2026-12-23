import { test, expect } from '@playwright/test'

const release = 'https://github.com/nabil-2/safar/releases/download/v1.0.1/'

test('the installation guide, QR code and return to the planner work offline', async ({
  context,
  page,
}) => {
  await page.goto('./')
  await expect(page.locator('.offline-badge.is-ready')).toBeVisible({ timeout: 40000 })
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Get app for Android, iPhone and iPad' }).click()
  await expect(page.getByRole('heading', { name: 'Download Safar' })).toBeVisible()
  await expect(page.locator('.verify-row')).toContainText('require internet')
  await expect(page.locator('img')).toHaveCount(4)
  await expect
    .poll(() =>
      page.evaluate(() => Array.from(document.images).every((image) => image.naturalWidth > 0)),
    )
    .toBe(true)
  await page.getByRole('link', { name: 'Safar home' }).click()
  await page.getByRole('navigation').getByRole('link', { name: 'Trip planner' }).click()
  await expect(page.getByRole('button', { name: 'Multi-city' })).toBeVisible()
})

test('the phone and tablet download page offers APK and IPA files and explains signing', async ({
  page,
}) => {
  await page.goto('./')
  await expect(page.locator('.offline-badge.is-ready')).toBeVisible({ timeout: 40000 })
  const download = page.getByRole('link', { name: 'Get app for Android, iPhone and iPad' })
  await expect(download).toBeVisible()
  expect(
    await page.locator('.teaser').evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('viaduct')
  await download.click()
  await expect(page).toHaveURL(/download\.html$/)
  const apk = page.getByRole('link', { name: 'Download APK' })
  const ipa = page.getByRole('link', { name: 'Download IPA' })
  await expect(apk).toHaveAttribute('href', release + 'Safar-1.0.1.apk')
  await expect(ipa).toHaveAttribute('href', release + 'Safar-1.0.1.ipa')
  await expect(ipa).toHaveAccessibleDescription(/Unsigned/)
  await expect(page.locator('#apple')).toContainText('signature and provisioning')
  const install = await page
    .getByRole('link', { name: 'Open the IPA in AltStore' })
    .getAttribute('href')
  expect(new URL(install!).searchParams.get('url')).toBe(await ipa.getAttribute('href'))
  const source = await page
    .getByRole('link', { name: 'add Safar as a source' })
    .getAttribute('href')
  expect(new URL(source!).searchParams.get('url')).toBe(
    'https://nabil-2.github.io/safar/altstore.json',
  )
  const listing = await (await page.request.get('./altstore.json')).json()
  expect(listing.apps[0].versions[0].downloadURL).toBe(await ipa.getAttribute('href'))
  expect(listing.apps[0].versions[0].sha256).toMatch(/^[a-f0-9]{64}$/)
  await page.getByRole('link', { name: 'Scan on your phone' }).click()
  await expect(page.locator('.scan img')).toBeInViewport()
  await expect
    .poll(() => page.locator('.scan img').evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBe(410)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(page.getByRole('link', { name: 'SHA-256 checksums' })).toHaveAttribute(
    'href',
    release + 'SHA256SUMS',
  )
  for (const width of [320, 375, 390, 430, 768, 820, 1024, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width + 1,
    )
    await expect(apk).toBeInViewport()
    await expect(ipa).toBeInViewport()
  }
  await page.goto('./about.html')
  await page
    .locator('.intro-hero')
    .getByRole('link', { name: /Download Safar/ })
    .click()
  await expect(apk).toBeVisible()
  await page.goto('./')
  await page.locator('.offline-badge').click()
  await expect(page.getByRole('link', { name: /Download the mobile app/ })).toHaveAttribute(
    'href',
    './download.html',
  )
})
