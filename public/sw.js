/* The production build replaces the manifest token with a revision and
 * the complete static asset list. Remote services never enter these caches. */
const manifest = self.SAFAR_BUILD
const prefix = 'safar-' + new URL(self.registration.scope).pathname + '-'
const shell = prefix + 'app-' + manifest.revision
const historyName = prefix + 'flights-' + manifest.archive
const scoped = (path) => new URL(path, self.registration.scope).href
const core = new Set(manifest.files.map(scoped))
const shards = new Set(manifest.tracks.map(scoped))

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell)
      // A failed download prevents replacement of the previous working app.
      await cache.addAll([...core].map((path) => new Request(path, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== shell && key !== historyName) await caches.delete(key)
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
  const key = core.has(href) ? shell : shards.has(href) ? historyName : null
  if (!key) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(key)
      const local = await cache.match(href)
      if (local) return local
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

let loading = false
let stop = false
async function report(port) {
  const [a, b] = await Promise.all([caches.open(shell), caches.open(historyName)])
  const existing = new Set((await a.keys()).map((v) => v.url))
  const ready = [...core].every((url) => existing.has(url))
  const count = (await b.keys()).filter((req) => shards.has(req.url)).length
  port.postMessage({ ready, count, total: shards.size, loading, bytes: manifest.bytes })
}
self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (!port) return
  event.waitUntil(
    (async () => {
      try {
        if (event.data === 'stop') stop = true
        if (event.data === 'remove' && !loading) await caches.delete(historyName)
        if (event.data === 'download' && !loading) {
          stop = false
          loading = true
          try {
            const cache = await caches.open(historyName)
            const existing = new Set((await cache.keys()).map((v) => v.url))
            const queue = [...shards].filter((u) => !existing.has(u))
            let count = shards.size - queue.length
            async function consume() {
              while (queue.length && !stop) {
                const path = queue.shift()
                const response = await fetch(path)
                if (!response.ok) throw new Error('Flight history is temporarily unavailable.')
                await cache.put(path, response)
                count++
                if (count % 5 === 0 || count === shards.size)
                  port.postMessage({ count, total: shards.size, loading: true })
              }
            }
            await Promise.all([consume(), consume(), consume()])
          } finally {
            stop = true
            loading = false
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
          loading: false,
        })
      } finally {
        port.close()
      }
    })(),
  )
})
