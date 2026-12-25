// The room as this browser remembers it: which cells of it have ever been seen by a match, where somebody walked,
// where the dead matches lie, and what day it last was.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import type { Buffers, Stage } from '@core/stage'
import { BOX_MIN, BOX_SIZE, GRID, HALF, prints, seen } from './age'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { Fn, If, instancedArray, instanceIndex, ivec2, luminance, perspectiveDepthToViewZ, smoothstep, texture, uniform, vec3, vec4 } = TSL as any

const COUNT = GRID.x * GRID.y * GRID.z
const SLICES = 6

export interface Step { x: number; z: number; r: number; left: boolean }
export interface Spent { p: [number, number, number]; r: number; front: number }
export interface Kept {
  day: string
  nights: number
  cells: Uint8Array | null
  steps: Step[]
  spent: Spent[]
  stand: { x: number; z: number; yaw: number } | null
}
const blank = (): Kept => ({ day: '', nights: 0, cells: null, steps: [], spent: [], stand: null })

function open(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      const q = indexedDB.open('one-match', 1)
      q.onupgradeneeded = () => q.result.createObjectStore('room')
      q.onsuccess = () => done(q.result)
      q.onerror = q.onblocked = () => done(null)
    } catch { done(null) }
  })
}

/** The visitor's own calendar day. */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export async function memory(st: Stage) {
  const db = await open()
  let kept = blank()
  if (db) {
    const got: any = await new Promise((ok) => { const q = db.transaction('room').objectStore('room').get('kept'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null) })
    if (got) kept = { ...blank(), ...got }
  }
  if (kept.cells && kept.cells.length !== COUNT) kept.cells = null

  const cells: any = instancedArray(COUNT, 'float')
  const start = cells.value.array as Float32Array
  const bytes = seen.image.data as Uint8Array
  if (kept.cells) { bytes.set(kept.cells); for (let i = 0; i < COUNT; i++) start[i] = kept.cells[i] / 255; seen.needsUpdate = true }
  cells.value.needsUpdate = true

  const u = { view: uniform(new THREE.Matrix4()), tx: uniform(1), ty: uniform(1), near: uniform(0.03), far: uniform(14), w: uniform(1), h: uniform(1), dw: uniform(1), dh: uniform(1), phase: uniform(0, 'uint'), dt: uniform(0) }
  let picture: any = null
  let depth: any = null
  let kernel: any = null
  let from: { color: any; depth: any } | null = null
  const view = new THREE.Matrix4()
  let phase = 0

  /** A cell is remembered when the picture shows it, lit, for about as long as it takes to notice something. */
  function build() {
    picture = texture(from!.color.value)
    depth = texture(from!.depth.value)
    kernel = Fn(() => {
      const id = instanceIndex.mul(SLICES).add(u.phase).toConst()
      const x = id.mod(GRID.x), y = id.div(GRID.x).mod(GRID.y), z = id.div(GRID.x * GRID.y)
      const at = vec3(x, y, z).add(0.5).div(vec3(GRID.x, GRID.y, GRID.z)).mul(vec3(BOX_SIZE)).add(vec3(BOX_MIN))
      const v = u.view.mul(vec4(at, 1)).toConst()
      const d = v.z.negate().toConst()
      If(d.greaterThan(0.12), () => {
        const nx = v.x.div(d.mul(u.tx)).toConst()
        const ny = v.y.div(d.mul(u.ty)).toConst()
        If(nx.abs().lessThan(0.99).and(ny.abs().lessThan(0.99)), () => {
          const ux = nx.mul(0.5).add(0.5).toConst(), uy = ny.mul(-0.5).add(0.5).toConst()
          const there = perspectiveDepthToViewZ((depth.load(ivec2(ux.mul(u.dw), uy.mul(u.dh))) as any).r, u.near, u.far).negate()
          If(there.sub(d).abs().lessThan(0.1), () => {
            const l = luminance((picture.load(ivec2(ux.mul(u.w), uy.mul(u.h))) as any).rgb)
            const c = cells.element(id)
            c.assign(c.add(smoothstep(0.012, 0.16, l).mul(u.dt).mul(1.7)).min(1))
          })
        })
      })
    })().compute(Math.ceil(COUNT / SLICES))
  }

  function drawPrints() {
    const c = (prints.image as HTMLCanvasElement).getContext('2d')!
    c.fillStyle = '#000'
    c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    for (const s of kept.steps) foot(c, s)
    prints.needsUpdate = true
  }
  function foot(c: CanvasRenderingContext2D, s: Step) {
    const k = c.canvas.width / (HALF.x * 2)
    c.save()
    c.translate((s.x + HALF.x) * k, (s.z + HALF.z) * k)
    c.rotate(-s.r)
    c.scale(k * (s.left ? -1 : 1), k)
    c.fillStyle = 'rgba(255,255,255,.62)'
    c.filter = 'blur(1.4px)'
    c.beginPath(); c.ellipse(0.004, -0.062, 0.043, 0.082, 0.06, 0, 7); c.fill()
    c.beginPath(); c.ellipse(-0.002, 0.088, 0.033, 0.043, 0, 0, 7); c.fill()
    c.restore()
    c.filter = 'none'
  }
  drawPrints()

  let writing: Promise<void> | null = null
  const api = {
    get kept() { return kept },
    /** Hand over the picture and its depth, from inside the pipeline. */
    watch(color: any, g: Buffers) { from = { color, depth: g.depth } },
    /** Call before the frame is drawn, while the match burns. Looks at the frame before. */
    look(dt: number) {
      if (!from?.color.value || !st.webgpu) return
      if (!kernel) build()
      picture.value = from.color.value
      depth.value = from.depth.value
      const c = picture.value.image, d = depth.value.image
      u.w.value = c.width; u.h.value = c.height; u.dw.value = d.width; u.dh.value = d.height
      u.dt.value = dt * SLICES
      u.phase.value = phase = (phase + 1) % SLICES
      u.view.value.copy(view)
      st.renderer.compute(kernel)
      view.copy(st.camera.matrixWorld).invert()
      u.ty.value = Math.tan((st.camera.fov * Math.PI) / 360)
      u.tx.value = u.ty.value * st.camera.aspect
      u.near.value = st.camera.near
      u.far.value = st.camera.far
    },
    /** Brings what was seen back from the GPU, into the dark. */
    async recall() {
      if (!st.webgpu || !kernel) return
      const got = new Float32Array(await st.renderer.getArrayBufferAsync(cells.value) as ArrayBuffer)
      for (let i = 0; i < COUNT; i++) bytes[i] = Math.round(Math.min(1, got[i]) * 255)
      seen.needsUpdate = true
      kept.cells = bytes.slice()
    },
    step(s: Step) {
      s.x = +s.x.toFixed(3); s.z = +s.z.toFixed(3); s.r = +s.r.toFixed(3)
      kept.steps.push(s)
      if (kept.steps.length > 900) kept.steps.shift()
      foot((prints.image as HTMLCanvasElement).getContext('2d')!, s)
      prints.needsUpdate = true
    },
    save(): Promise<void> {
      if (!db) return Promise.resolve()
      return (writing = new Promise((ok) => { const q = db.transaction('room', 'readwrite').objectStore('room').put(kept, 'kept'); q.onsuccess = q.onerror = () => ok() }))
    },
    /** 0..1 of the cells that ever get light. */
    get known() { let n = 0; for (let i = 0; i < COUNT; i++) if (bytes[i] > 60) n++; return n },
    drawPrints,
  }
  void writing
  return api
}
export type Memory = Awaited<ReturnType<typeof memory>>
