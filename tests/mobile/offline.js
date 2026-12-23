// Loaded only in the simulator test copy, or through the Android debug bridge.
// Exercise the same calculator, data files, worker and native storage used on a trip.
;(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const one = (selector) => document.querySelector(selector)
  const find = (title) =>
    Array.from(document.querySelectorAll('button')).find(
      (el) => el.offsetWidth && !el.disabled && el.textContent.trim() === title,
    )
  const check = (v, text) => {
    if (!v) throw new Error(text)
  }
  const until = async (label, read) => {
    const end = Date.now() + 95000
    do {
      const result = await read()
      if (result) return result
      await wait(120)
    } while (Date.now() < end)
    throw new Error('Timed out waiting for ' + label + ' ' + (one('[role=alert]')?.innerText || ''))
  }
  const tap = async (text) => (await until(text, () => find(text))).click()
  function fill(node, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value)
    node.dispatchEvent(new Event('input', { bubbles: true }))
    node.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const log = []
  addEventListener('error', (event) => log.push(String(event.message)))
  addEventListener('unhandledrejection', (event) => log.push(String(event.reason)))
  const bridge = window.Capacitor
  const ios = bridge.getPlatform() === 'ios'
  if (ios) Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  const result = async (step, detail) => {
    const data = { step, detail, log, width: innerWidth, height: innerHeight, url: location.hash }
    window.safarTest = data
    if (ios) {
      const fs = bridge.Plugins.Filesystem
      await fs.writeFile({
        directory: 'DOCUMENTS',
        path: step + '.json',
        data: JSON.stringify(data),
        encoding: 'utf8',
      })
      if (step !== 'today') return
      await until('screenshot ' + step, async () => {
        try {
          await fs.stat({ directory: 'DOCUMENTS', path: step + '.done' })
          return true
        } catch {
          return false
        }
      })
    } else await wait(1000)
  }
  const snapshot = async (step, detail) => {
    await document.fonts.ready
    await wait(420)
    const root = document.documentElement
    const width = root.scrollWidth
    check(
      width <= root.clientWidth + 1,
      step + ' overflows horizontally, ' + width + ' > ' + root.clientWidth,
    )
    const main = Array.from(document.querySelectorAll('main')).find((el) => el.offsetHeight > 0)
    check(
      main && main.clientWidth >= Math.min(280, root.clientWidth * 0.8),
      'Collapsed ' + step + ' layout',
    )
    check(!log.length, log.join(', '))
    await result(step, detail)
  }
  try {
    await until('native offline status', () => one('.offline-badge.is-ready'))
    check(bridge.isNativePlatform(), 'Native bridge missing')
    check(!navigator.onLine, 'Expected simulated or real airplane mode')
    if (ios && localStorage.getItem('test-timeline')) {
      const expected = localStorage.getItem('test-timeline')
      one('nav a[href="#saved"]').click()
      ;(await until('native trip after restart', () => one('.saved-main'))).click()
      const timeline = await until('restored timeline', () => one('.timeline'))
      check(timeline.innerText === expected, 'Saved times differ after restart')
      const dawn = Array.from(timeline.querySelectorAll('button.tl-entry')).find((entry) =>
        entry.textContent.includes('Fajr'),
      )
      check(dawn, 'First dawn missing from restored timeline')
      dawn.click()
      await until('prayer details', () => one('.tl-detail'))
      check(
        one('.selected-time strong').textContent === dawn.querySelector('.tl-time b').textContent,
        'Altitude profile and prayer timetable have different times',
      )
      check(one('.tl-detail').textContent.includes('Unrounded time'), 'Missing crossing time')
      await tap('Compare paths')
      const table = await until('path comparison', () => one('.path-comparison table'))
      check(table.innerText.includes('5 of 5'), 'Incomplete comparison')
      await snapshot('restored', table.innerText.slice(0, 200))
      return
    }
    await until(
      'daily schedule',
      () => one('.hijri') && document.body.innerText.includes('Maghrib'),
    )
    check(one('.hijri').innerText.includes('AH'), 'Hijri calendar failed')
    await snapshot('today', one('.hijri').innerText)
    one('nav a[href="#plan"]').click()
    await tap('Multi-city')
    fill(
      await until('flight date', () => one('[aria-label="Flight 1 departure date"]')),
      '2027-01-21',
    )
    await wait(200)
    await tap('Try SQ25 via FRA')
    await tap('Find flights')
    await tap('Add flights to trip')
    await tap('See prayer times')
    const timeline = await until('route crossings', () => one('.timeline'))
    check(one('.tl-wait') && timeline.innerText.includes('Fajr'), 'Flight or connection absent')
    await until('map', () => one('.leaflet-container'))
    await tap('Save offline')
    await tap('Save trip')
    await until('saved detail', () => location.hash.startsWith('#saved/') && one('.timeline'))
    scrollTo(0, 0)
    await until('confirmation dismissed', () => !one('.toast'))
    await wait(300)
    if (ios) localStorage.setItem('test-timeline', one('.timeline').innerText)
    await snapshot('journey', one('.timeline').innerText.slice(0, 310))
  } catch (e) {
    await result('error', String(e) + ' • ' + document.body.innerText.slice(-1200))
  }
})()
