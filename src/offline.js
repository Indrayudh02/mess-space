const DATA = 'saved-data'
const OUTBOX = 'outbox'
const READS = /\/rest\/v1\/rpc\/(hisab|opening|current_turn)$/

const offlineReply = () => new Response(
  JSON.stringify({ message: 'You are offline. Connect to the internet and try again.' }),
  { status: 503, headers: { 'Content-Type': 'application/json' } })

// Saves every successful read, and hands back the saved copy when there is no internet
export async function offlineFetch(input, init = {}) {
  const url = String(input.url ?? input)
  if (!url.includes('/rest/v1/')) return fetch(input, init)
  const method = (init.method || 'GET').toUpperCase()
  const isRead = method === 'GET' || READS.test(url)
  const key = url + (url.includes('?') ? '&' : '?') + 'body=' + encodeURIComponent(init.body ?? '')
  try {
    if (!navigator.onLine) throw new TypeError('offline')
    const res = await fetch(input, init)
    if (isRead && res.ok && 'caches' in window) {
      const cache = await caches.open(DATA)
      await cache.put(key, res.clone())
    }
    return res
  } catch (error) {
    if (error.name === 'AbortError') throw error
    const saved = isRead && 'caches' in window && await (await caches.open(DATA)).match(key, { ignoreVary: true })
    return saved || offlineReply()
  }
}

export function readOutbox() {
  try { return JSON.parse(localStorage.getItem(OUTBOX)) ?? [] } catch { return [] }
}

export function writeOutbox(list) {
  localStorage.setItem(OUTBOX, JSON.stringify(list))
  window.dispatchEvent(new Event('outbox-changed'))
}

export const queueBazar = (row) => writeOutbox([...readOutbox(), { row }])

export function clearSaved() {
  if ('caches' in window) caches.delete(DATA)
}
