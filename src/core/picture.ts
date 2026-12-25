import * as THREE from 'three/webgpu'
import { file } from './files.ts'

/**
 * Loads a picture as a texture and has it unpacked while the world is still being built.
 *
 * three leaves the unpacking to the moment a picture is sent to the graphics card, one after another on the page's own
 * thread. That was half of the whole wait for a room with thirty of them. Here the browser unpacks them side by side in the
 * background, and stage.ready() waits for the last of them before it sends anything.
 */
export async function picture(url: string): Promise<THREE.Texture> {
  let from = file(url)
  if (await able()) {
    // Fetched by hand, so that unpacking has it in memory. Asking for the same address again would download it twice in Safari.
    from = THREE.DefaultLoadingManager.resolveURL(from)
    const r = await fetch(from)
    if (!r.ok) throw new Error(`no picture at ${from}`)
    from = URL.createObjectURL(await r.blob())
  }
  const t = await new THREE.TextureLoader().loadAsync(from)
  await unpack(t)
  return t
}

/** The same for textures that were loaded some other way. Anything that is not a plain picture is left alone. */
export async function unpack(...textures: (THREE.Texture | null | undefined)[]) {
  if (!(await able())) return
  for (const t of textures) {
    const source = t?.source
    if (source?.data instanceof HTMLImageElement && !queue.includes(source) && !opening.has(source)) queue.push(source)
  }
  next()
}

const queue: THREE.Texture['source'][] = []
const opening = new Set<THREE.Texture['source']>()
const opened = new Map<THREE.Texture['source'], HTMLImageElement>()
let busy = 0
let done: (() => void)[] = []

/** Every picture loaded so far is ready to be sent. */
export const unpacked = () => new Promise<void>((ok) => { if (busy || queue.length) done.push(ok); else ok() })

/** Four at a time: more of them would hold up the small things in the browser's own queue that the world is waiting for. */
function next() {
  while (busy < 4 && queue.length) {
    busy++
    const source = queue.shift()!
    opening.add(source)
    open(source).catch(() => {}).finally(() => {
      busy--
      opening.delete(source)
      next()
      if (!busy && !queue.length) { for (const f of done) f(); done = [] }
    })
  }
}

async function open(source: THREE.Texture['source']) {
  const image = source.data as HTMLImageElement
  // It is in memory already, or has just been loaded and comes out of the browser's cache.
  const from = image.currentSrc || image.src
  const blob = await (await fetch(from, { cache: 'force-cache' })).blob()
  if (from.startsWith('blob:')) URL.revokeObjectURL(from)
  const big = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  // Somebody may have put a picture of their own in its place.
  if (source.data !== image) return big.close()
  ;(source as any).data = big
  opened.set(source, image)
  void settle()
}

/** WebGL cannot turn an unpacked picture the right way up, and a phone has no room for a few hundred megabytes of them. */
let asked: Promise<boolean> | undefined
const able = () => (asked ??= (async () => {
  // ?pics=old loads the way three does, to compare.
  if (new URLSearchParams(location.search).get('pics') === 'old' || matchMedia('(pointer: coarse)').matches) return false
  return !!(await navigator.gpu?.requestAdapter().catch(() => null))
})())

let waiting = false
/** Some seconds after the world is on screen everything has been sent. Then the small files take their places back. */
async function settle() {
  if (waiting) return
  waiting = true
  const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
  while (!document.documentElement.classList.contains('ready')) await pause(500)
  await pause(6000)
  waiting = false
  for (const [source, image] of opened) {
    const big = source.data
    if (big instanceof ImageBitmap) { (source as any).data = image; big.close() }
  }
  opened.clear()
}
