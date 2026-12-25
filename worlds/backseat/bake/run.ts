// bun worlds/backseat/bake/run.ts [part part ...]   sculpts whatever is missing, or the parts named. Then: bun pack.ts
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CACHE, save } from './io.ts'

if (!Bun.isMainThread) {
  const { parts } = await import('./car.ts')
  const { outer } = await import('./outer.ts')
  const table = { ...parts(), ...outer() }
  self.onmessage = (e: MessageEvent) => {
    const t = performance.now()
    const m = table[e.data]()
    save(e.data, m)
    postMessage({ name: e.data, tris: m.index.length / 3, verts: m.position.length / 3, ms: performance.now() - t })
  }
  postMessage(null)
} else if (import.meta.main) {
  const { parts } = await import('./car.ts')
  const { outer } = await import('./outer.ts')
  const all = [...Object.keys(parts()), ...Object.keys(outer())]
  const want = process.argv.slice(2).filter((a) => !a.startsWith('-'))
  const queue = want.length ? want : all.filter((n) => !existsSync(join(CACHE, n + '.mesh')))
  const left = [...queue]
  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, () => new Promise<void>((done) => {
    const w = new Worker(import.meta.url)
    w.onmessage = (e) => {
      if (e.data) console.log(e.data.name.padEnd(12), `${e.data.tris} tris`, `${Math.round(e.data.ms)}ms`)
      const next = left.shift()
      if (next) w.postMessage(next); else { w.terminate(); done() }
    }
    w.onerror = (e) => { console.error(e.message); done() }
  })))
  process.exit(0)
}
