/* global __CACHE_NAME__, __BASE_PATH__, __CORE_FILES__, __ENTRY_FILE__ */
const CACHE = __CACHE_NAME__
const BASE = __BASE_PATH__
const CORE = __CORE_FILES__
const ENTRY = __ENTRY_FILE__
const META = BASE + '.water-static-generation'
const LEGACY_REQUEST = BASE + '.water-legacy-update'
const scope = self.registration.scope
const scoped = (client) => client.url.startsWith(scope)
async function generations() {
  const rows = []
  for (const key of await caches.keys()) {
    if (!key.startsWith('health-water-v3-')) continue
    const cache = await caches.open(key)
    const stamp = await cache.match(META)
    if (stamp) rows.push({ key, ...(await stamp.json()) })
    else if (/^health-water-v3-[0-9a-f]{16}$/.test(key) && (await cache.match(BASE + 'index.html')))
      rows.push({ key, order: 0, active: true })
  }
  return rows
}
function mark(cache, active, order) {
  return cache.put(META, new Response(JSON.stringify({ active, order })))
}
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const retained = await cache.match(META)
      // A rollback may reuse a fingerprint still needed by an open window.
      if (retained && (await Promise.all(CORE.map((url) => cache.match(url)))).every(Boolean)) return
      try {
        await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })))
        const html = await cache.match(BASE + 'index.html')
        if (!html || !(await html.text()).includes(ENTRY)) throw new Error('incomplete shell')
        await mark(cache, false, 0)
      } catch (error) {
        if (!retained) await caches.delete(CACHE)
        throw error
      }
      for (const row of await generations())
        if (row.key !== CACHE && !row.active) await caches.delete(row.key)
    })(),
  )
})
function ask(client, message) {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const finish = (result) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(result)
    }
    const timer = setTimeout(() => finish({ reason: 'unavailable' }), 2500)
    channel.port1.onmessage = (event) => finish(event.data)
    try {
      client.postMessage(message, [channel.port2])
    } catch {
      finish({ reason: 'unavailable' })
    }
  })
}
let preparing = false
let legacyRequested = false
async function noteLegacyRequest() {
  // The frozen page has no reply port and cannot attest to any window's drafts.
  legacyRequested = true
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of windows.filter(scoped)) client.postMessage({ type: 'LEGACY_UPDATE_REQUIRED' })
  // A page opened later can read this generation's hint even after the worker sleeps.
  try {
    await (await caches.open(CACHE)).put(LEGACY_REQUEST, new Response('1'))
  } catch {
    // Even without space for the hint, the normal last-client-close lifecycle is safe.
  }
}
async function activate(event, data) {
  const source = event.source,
    reply = event.ports[0]
  if (!reply || !source || !scoped(source)) return
  if (preparing) {
    reply.postMessage('busy')
    return
  }
  preparing = true
  let clients = [],
    accepted = false
  try {
    clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(scoped)
    const current = (await generations()).filter((r) => r.active).sort((a, b) => b.order - a.order)[0]
    const activeCache = current && (await caches.open(current.key))
    const answers = await Promise.all(
      clients.map((c) =>
        ask(c, { type: 'PREPARE_UPDATE', id: data.id, discard: c.id === source.id && data.discard === true }),
      ),
    )
    for (const answer of answers) {
      if (answer?.reason) {
        reply.postMessage(answer.reason)
        return
      }
      if (
        !answer?.entry ||
        !activeCache ||
        !(
          await Promise.all([answer.entry, ...(answer.styles ?? [])].map((url) => activeCache.match(url)))
        ).every(Boolean)
      ) {
        reply.postMessage('older')
        return
      }
    }
    const latest = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(scoped)
    if (latest.some((c) => !clients.some((old) => old.id === c.id))) {
      reply.postMessage('changed')
      return
    }
    await self.skipWaiting()
    accepted = true
    reply.postMessage('accepted')
  } finally {
    if (!accepted) for (const c of clients) c.postMessage({ type: 'RELEASE_UPDATE', id: data.id })
    preparing = false
  }
}
self.addEventListener('message', (event) => {
  const data = event.data
  if (event.source?.type === 'window' && scoped(event.source) && self.registration.waiting) {
    if (data === 'ACTIVATE_UPDATE') {
      event.waitUntil(noteLegacyRequest())
      return
    }
    if (data?.type === 'LEGACY_UPDATE_STATUS' && event.ports[0]) {
      event.waitUntil(
        (async () => {
          const requested = legacyRequested || !!(await (await caches.open(CACHE)).match(LEGACY_REQUEST))
          event.ports[0].postMessage(requested)
        })(),
      )
      return
    }
  }
  if (data?.type === 'ACTIVATE_UPDATE') event.waitUntil(activate(event, data))
  if (data?.type === 'CORE_STATUS' && event.ports[0])
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE)
        const ready =
          CORE.includes(data.entry) &&
          (data.styles ?? []).every((url) => CORE.includes(url)) &&
          (await Promise.all(CORE.map((url) => cache.match(url)))).every(Boolean)
        event.ports[0].postMessage(ready)
      })(),
    )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const rows = await generations()
      const prior = rows.filter((r) => r.key !== CACHE && r.active).sort((a, b) => b.order - a.order)[0]
      const cache = await caches.open(CACHE)
      await cache.delete(LEGACY_REQUEST)
      legacyRequested = false
      await mark(cache, true, (prior?.order ?? 0) + 1)
      for (const row of rows) if (row.key !== CACHE && row.key !== prior?.key) await caches.delete(row.key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE))
    return
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => (await (await caches.open(CACHE)).match(BASE + 'index.html')) || fetch(request))(),
    )
    return
  }
  if (
    url.search ||
    (!CORE.includes(url.pathname) &&
      !['assets/', 'models/', 'wasm/'].some((p) => url.pathname.startsWith(BASE + p)))
  )
    return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const saved = await cache.match(request, { ignoreVary: true })
      if (saved) return saved
      if (url.pathname.startsWith(BASE + 'assets/')) {
        for (const row of await generations())
          if (row.active && row.key !== CACHE) {
            const old = await (await caches.open(row.key)).match(request, { ignoreVary: true })
            if (old) return old
          }
      }
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') {
        try {
          await cache.put(request, response.clone())
        } catch {
          /* An optional asset can still be used online. */
        }
      }
      return response
    })(),
  )
})
