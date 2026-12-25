/** What you drew stays drawn. A list of strokes, a few hundred kilobytes at most, in this browser only. */
const NAME = 'velvet', STORE = 'cloth', KEY = 'strokes-1'

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const q = indexedDB.open(NAME, 1)
  q.onupgradeneeded = () => { q.result.createObjectStore(STORE) }
  q.onsuccess = () => ok(q.result)
  q.onerror = () => no(q.error)
})

export async function recall(): Promise<Uint16Array | null> {
  try {
    const db = await open()
    return await new Promise((ok) => {
      const q = db.transaction(STORE).objectStore(STORE).get(KEY)
      q.onsuccess = () => ok(q.result instanceof ArrayBuffer ? new Uint16Array(q.result) : null)
      q.onerror = () => ok(null)
    })
  } catch { return null }
}

export async function remember(data: Uint16Array) {
  try {
    const db = await open()
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(data.buffer, KEY)
    db.close()
  } catch {}
}
