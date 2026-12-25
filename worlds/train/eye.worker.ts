import { HandLandmarker } from '@mediapipe/tasks-vision'
import type { FromWorker } from './eye.ts'

// The library reports its own start-up as an error. It is not one.
const complain = console.error
console.error = (...a: unknown[]) => { if (!/^INFO:/.test(String(a[0]))) complain(...a) }
/**
 * The hand library sends usage statistics to its makers once a minute. No picture is in them, but nobody here was asked.
 * So nothing in this worker can speak to anyone: it may read files from this site, and that is all.
 */
const read = self.fetch.bind(self)
self.fetch = ((what: RequestInfo | URL, how?: RequestInit) => {
  const url = new URL(what instanceof Request ? what.url : String(what), location.href)
  const method = (how?.method ?? (what instanceof Request ? what.method : 'GET')).toUpperCase()
  const ours = url.origin === location.origin || (url.protocol === 'blob:' && url.origin === location.origin) || url.protocol === 'data:'
  return ours && method === 'GET' && !how?.body ? read(what, how) : Promise.resolve(new Response(null, { status: 200 }))
}) as typeof fetch
for (const way of ['XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'BroadcastChannel']) Object.defineProperty(self, way, { value: undefined, configurable: false, writable: false })

const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move)
let hands: HandLandmarker | null = null

/** The files come squeezed to less than half. A server that has already unpacked one is fine too. */
async function open(url: string, type: string) {
  const r = await read(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  const b = await r.arrayBuffer(), head = new Uint8Array(b, 0, 2)
  const whole = head[0] === 0x1f && head[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b
  return new Blob([whole], { type })
}

async function start(base: string) {
  const [loader, code, model] = await Promise.all([open(base + 'loader.bin', 'text/javascript'), open(base + 'code.bin', 'application/wasm'), open(base + 'model.bin', 'application/octet-stream').then((x) => x.arrayBuffer())])
  const files = { wasmLoaderPath: URL.createObjectURL(loader), wasmBinaryPath: URL.createObjectURL(code) }
  const make = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate },
    runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4,
  })
  hands = await make('CPU')
}

const flat = (list: { x: number; y: number; z: number }[]) => { const a = new Float32Array(63); list.forEach((p, i) => { a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z }); return a }

self.onmessage = async (e: MessageEvent<{ base?: string; picture?: ImageBitmap; at?: number }>) => {
  const { base, picture, at } = e.data
  if (base) { try { await start(base); post({ ready: true }) } catch (err) { post({ failed: String(err) }) } return }
  if (!picture) return
  let r: ReturnType<HandLandmarker['detectForVideo']> | null = null
  try { r = hands?.detectForVideo(picture, at ?? 0) ?? null } catch {}
  picture.close()
  if (!r?.landmarks[0] || !r.worldLandmarks[0]) { post({ none: true }); return }
  const image = flat(r.landmarks[0]), world = flat(r.worldLandmarks[0])
  post({ image, world, left: r.handedness[0]?.[0]?.categoryName === 'Left' }, [image.buffer, world.buffer])
}
