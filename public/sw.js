/* The production build replaces the manifest token with a revision and
 * the complete static asset list. Remote services never enter these caches. */
const manifest = self.SAFAR_BUILD
const prefix = 'safar-' + new URL(self.registration.scope).pathname + '-'
const shell = prefix + 'app-' + manifest.revision
const historyName = prefix + 'flights-' + manifest.archive
const summerName = prefix + 'summer-' + manifest.summer
const timesName = prefix + 'times-' + manifest.timings
const scoped = (path) => new URL(path, self.registration.scope).href
const core = new Set(manifest.files.map(scoped))
const shards = new Set(manifest.tracks.map(scoped))
const timingShards = new Set(manifest.times.map(scoped))
const trackCache = (path) =>
  path.startsWith(scoped('data/flights/07/')) ? summerName : historyName

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell)
      // A failed download prevents replacement of the previous working app.
      await cache.addAll([...core].map((path) => new Request(path, { cache: 'reload' })))
      // On an update let open tabs finish with their original lazy modules.
      // The app can explicitly activate a waiting release after a save.
      if (!self.registration.active) await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && ![shell, historyName, summerName, timesName].includes(key))
          await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const path = new URL(request.url)
  path.search = ''
  path.hash = ''
  const href = path.href === self.registration.scope ? scoped('index.html') : path.href
  const key = core.has(href)
    ? shell
    : shards.has(href)
      ? trackCache(href)
      : timingShards.has(href)
        ? timesName
        : null
  if (!key) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(key)
      const local = await cache.match(href)
      if (local) return local
      if (request.cache === 'only-if-cached') return new Response(null, { status: 504 })
      const response = await fetch(href)
      if (response.ok) {
        try {
          await cache.put(href, response.clone())
        } catch {
          /* Let low-storage clients continue online. */
        }
      }
      return response
    })(),
  )
})

let loading = ''
let stop = false
async function report(port) {
  const [a, b, c, d] = await Promise.all([
    caches.open(shell),
    caches.open(historyName),
    caches.open(timesName),
    caches.open(summerName),
  ])
  const existing = new Set((await a.keys()).map((v) => v.url))
  const ready = [...core].every((url) => existing.has(url))
  const count = [...(await b.keys()), ...(await d.keys())].filter((req) =>
    shards.has(req.url),
  ).length
  const timingCount = (await c.keys()).filter((req) => timingShards.has(req.url)).length
  port.postMessage({
    ready,
    count,
    total: shards.size,
    loading,
    bytes: manifest.bytes,
    timingCount,
    timingTotal: timingShards.size,
    timingBytes: manifest.timingBytes,
    error: undefined,
  })
}
self.addEventListener('message', (event) => {
  if (event.data === 'activate') {
    event.waitUntil(self.skipWaiting())
    return
  }
  const port = event.ports[0]
  if (!port) return
  event.waitUntil(
    (async () => {
      try {
        if (event.data === 'stop') stop = true
        const times = event.data === 'download-times' || event.data === 'remove-times'
        const keys = times ? [timesName] : [historyName, summerName]
        const files = times ? timingShards : shards
        if ((event.data === 'remove' || event.data === 'remove-times') && !loading)
          await Promise.all(keys.map((key) => caches.delete(key)))
        if ((event.data === 'download' || event.data === 'download-times') && !loading) {
          stop = false
          loading = event.data
          try {
            const stores = new Map(
              await Promise.all(keys.map(async (key) => [key, await caches.open(key)])),
            )
            const existing = new Set(
              (await Promise.all([...stores.values()].map((cache) => cache.keys())))
                .flat()
                .map((v) => v.url),
            )
            const queue = [...files].filter((u) => !existing.has(u))
            let count = files.size - queue.length
            async function consume() {
              while (queue.length && !stop) {
                const path = queue.shift()
                const cache = stores.get(times ? timesName : trackCache(path))
                const response = await fetch(path)
                if (!response.ok) throw new Error('Flight history is temporarily unavailable.')
                await cache.put(path, response)
                count++
                if (count % 5 === 0 || count === files.size)
                  port.postMessage(
                    times
                      ? { timingCount: count, timingTotal: files.size, loading }
                      : { count, total: files.size, loading },
                  )
              }
            }
            await Promise.all([consume(), consume(), consume()])
          } finally {
            stop = true
            loading = ''
          }
        }
        if (event.data === 'repair') {
          const cache = await caches.open(shell)
          for (const href of core) if (!(await cache.match(href))) await cache.add(href)
        }
        await report(port)
      } catch (e) {
        port.postMessage({
          error: e.message || 'Reconnect to retry this download.',
          loading: '',
        })
      } finally {
        port.close()
      }
    })(),
  )
})
