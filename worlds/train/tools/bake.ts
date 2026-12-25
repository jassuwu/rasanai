// Makes the seated crowd: bun worlds/train/tools/bake.ts
import { MeshoptSimplifier } from 'meshoptimizer'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { people } from '../../../src/core/people/cast.gen.ts'
import { site } from '../../../tools/site.ts'

const root = resolve(import.meta.dirname, '../../..')
const out = resolve(root, 'public/worlds/train')
const LIKE = ['kabir', 'nila', 'arjun', 'amma', 'appa', 'gopal', 'asha', 'farah', 'ravi', 'kavya', 'rohan', 'zoya', 'tara', 'imran', 'meera', 'aman', 'dev']
const ids = LIKE.filter((x) => x in people).slice(0, 12)
const poses = ['outRight', 'sleepLeft', 'phone', 'ahead', 'sleepRight', 'outLeft', 'stand', 'standB']
const plan: [string, string][] = Array.from({ length: 24 }, (_, i) => [ids[(i * 5 + Math.floor(i / 12) * 3) % ids.length], poses[i % poses.length]])
const TARGET = 1150

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log(m.text()) })
page.on('pageerror', (e) => console.log(String(e)))
await page.goto(`${await site()}/worlds/train/tools/bake.html`)
await page.waitForFunction(() => 'bake' in window)
const r = await page.evaluate(([a, b]) => (window as any).bake(a, b), [ids, plan] as const) as { atlas: string; riders: { id: string; pose: string; sex: string; pos: number[]; uv: number[]; idx: number[] }[] }
await browser.close()

await MeshoptSimplifier.ready
const head: object[] = []
const chunks: Uint8Array[] = []
let at = 0
for (const m of r.riders) {
  const pos = Float32Array.from(m.pos), uv = Float32Array.from(m.uv)
  const [idx, error] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(m.idx), pos, 3, uv, 2, [1.2, 1.2], null, TARGET * 3, 0.06, ['LockBorder' as never].slice(1))
  const [remap, count] = MeshoptSimplifier.compactMesh(idx)
  const P = new Int16Array(count * 4), U = new Uint16Array(count * 2)
  for (let i = 0; i < pos.length / 3; i++) { const k = remap[i]; if (k === 0xffffffff) continue; for (let j = 0; j < 3; j++) P[k * 4 + j] = Math.round(pos[i * 3 + j] * 16000); for (let j = 0; j < 2; j++) U[k * 2 + j] = Math.round(uv[i * 2 + j] * 65535) }
  const I = Uint16Array.from(idx)
  const pad = I.length % 2 ? new Uint8Array(2) : new Uint8Array(0)
  head.push({ pose: m.pose, id: m.id, vertices: count, indices: I.length, at })
  for (const b of [new Uint8Array(P.buffer), new Uint8Array(U.buffer), new Uint8Array(I.buffer), pad]) { chunks.push(b); at += b.length }
  console.log(m.id, m.pose, m.idx.length / 3, '->', idx.length / 3, 'error', error.toFixed(3))
}
const json = new TextEncoder().encode(JSON.stringify(head).padEnd(Math.ceil(JSON.stringify(head).length / 4) * 4))
const file = new Uint8Array(4 + json.length + at)
new DataView(file.buffer).setUint32(0, json.length, true)
file.set(json, 4)
let o = 4 + json.length
for (const c of chunks) { file.set(c, o); o += c.length }
mkdirSync(out, { recursive: true })
writeFileSync(resolve(out, 'riders.bin'), file)
writeFileSync(resolve(out, 'riders.webp'), Buffer.from(r.atlas.split(',')[1], 'base64'))
console.log('riders.bin', file.length, 'people', ids.join(' '))
process.exit(0)
