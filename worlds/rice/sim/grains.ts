import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { COUNT, D, GRID, LAYERS_Y, MAX_CAPS, MAX_SITES, SKIN, heap, mouth } from './units'
import * as wgsl from './shaders'

export interface Collider {
  a: THREE.Vector3; b: THREE.Vector3; ra: number; rb: number; q: THREE.Quaternion
}
/** What the grains did last frame, read back a few frames late. */
export interface Activity {
  awake: number; skin: number; skinSpeed: number; hits: number; hitSpeed: number; motion: number; parked: number; airborne: number; riding: number; carried: number
  /** Stuck to the hand, and on the way down from it. */
  clinging: number; aloft: number
  /** Swallowed by the bed since it last asked. */
  owed: number
  /** 8 by 8 over the sack mouth, x then z. */
  map: Int32Array
  /** Grains the bed has taken in, per column. */
  deposit: Int32Array
  fresh: boolean
}

/** The solver is only sound at short steps, so a slow frame gets more of them, not longer ones. */
const STEP = 1 / 180
const MOST_STEPS = 6
const SOLVES = 2
const FRAME_BYTES = 80 + MAX_CAPS * 96

export type Grains = Awaited<ReturnType<typeof makeGrains>>

export async function makeGrains(renderer: THREE.WebGPURenderer) {
  const backend = renderer.backend as any
  const device = backend.device as GPUDevice
  const rnd = random('rice')

  const start = new Float32Array(COUNT * 4)
  const spin = new Float32Array(COUNT * 8)
  const state = new Uint32Array(COUNT)
  let n = 0
  const q = new THREE.Quaternion(), e = new THREE.Euler()
  const pitch = D * 1.02
  for (let layer = 0; layer < 4 && n < COUNT; layer++) {
    for (let row = -80; row <= 80; row++) {
      for (let col = -80; col <= 80; col++) {
        const x = (col + (row & 1) * 0.5 + (layer % 2) * 0.5) * pitch + (rnd() - 0.5) * 0.0006
        const z = (row * 0.866 + (layer % 2) * 0.29) * pitch + (rnd() - 0.5) * 0.0006
        if (Math.hypot(x, z) > mouth(Math.atan2(z, x)) - D * 0.6 || n >= COUNT) continue
        start[n * 4] = x
        start[n * 4 + 1] = heap(x, z) + D * (0.5 + layer * 0.84) + rnd() * 0.0003
        start[n * 4 + 2] = z
        n++
      }
    }
  }
  for (let i = 0; i < COUNT; i++) {
    if (i >= n) { state[i] = 4; start[i * 4 + 1] = -9 }
    q.setFromEuler(e.set((rnd() - 0.5) * 6.28, rnd() * 6.28, (rnd() - 0.5) * 0.7, 'YZX'))
    spin.set([q.x, q.y, q.z, q.w], i * 4)
    spin[(COUNT + i) * 4 + 3] = rnd()
  }

  const attribute = (array: Float32Array, name: string) => {
    const a = new THREE.StorageInstancedBufferAttribute(array, 4)
    a.name = name
    ;(renderer as any)._attributes.update(a, 3)
    return a
  }
  const DRAWN = COUNT + SKIN
  const position = attribute(new Float32Array(DRAWN * 4), 'rice drawn position')
  const before = attribute(new Float32Array(DRAWN * 4), 'rice drawn before')
  const rotation = attribute(new Float32Array(DRAWN * 4), 'rice drawn rotation')
  const draw = new THREE.IndirectStorageBufferAttribute(new Uint32Array(5), 5)
  ;(renderer as any)._attributes.update(draw, 4)
  const bufferOf = (a: THREE.BufferAttribute) => backend.get(a).buffer as GPUBuffer

  const make = (bytes: number, usage: number, label: string) => device.createBuffer({ size: bytes, usage, label })
  const { STORAGE, COPY_DST, COPY_SRC, UNIFORM, MAP_READ } = GPUBufferUsage
  const P = make(COUNT * 16, STORAGE | COPY_DST | COPY_SRC, 'rice position'), B = make(COUNT * 16, STORAGE | COPY_DST, 'rice position before'), O = make(COUNT * 32, STORAGE | COPY_DST, 'rice rotation')
  device.queue.writeBuffer(P, 0, start); device.queue.writeBuffer(B, 0, start); device.queue.writeBuffer(O, 0, spin)
  const drawnCount = make(32, UNIFORM | COPY_DST, 'rice drawn count')
  const list = make(DRAWN * 8, STORAGE, 'rice drawn list')
  const drawn = bufferOf(draw)
  const Q = make(COUNT * 16, STORAGE, 'rice step start')
  const V = make(COUNT * 32, STORAGE | COPY_SRC, 'rice velocity')
  const S = make(COUNT * 4, STORAGE | COPY_DST | COPY_SRC, 'rice state')
  device.queue.writeBuffer(S, 0, state)
  const cells = GRID * GRID * LAYERS_Y
  const count = make(cells * 4, STORAGE | COPY_DST, 'rice cells')
  const items = make(cells * 16, STORAGE, 'rice cell items')
  const bed = make(GRID * GRID * 8, STORAGE | COPY_DST, 'rice bed')
  const stats = make(wgsl.STATS_SIZE * 4, STORAGE | COPY_DST | COPY_SRC, 'rice stats')
  const sites = make(MAX_SITES * 16, STORAGE | COPY_DST, 'rice handful')
  const frame = make(FRAME_BYTES, UNIFORM | COPY_DST, 'rice frame')
  const steps = Array.from({ length: MOST_STEPS }, (_, i) => make(16, UNIFORM | COPY_DST, 'rice step ' + i))

  const pipe = (code: string, label: string) => device.createComputePipelineAsync({ label, layout: 'auto', compute: { module: device.createShaderModule({ code, label }), entryPoint: 'main' } })
  const group = (p: GPUComputePipeline, index: number, buffers: GPUBuffer[]) =>
    device.createBindGroup({ layout: p.getBindGroupLayout(index), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) })
  // Side by side, and while the pictures are still loading: one after another they cost a first visit seconds.
  const [integrate, insert, solve, finish, counting, settle, choose, gatherDrawn, patch] = await Promise.all([
    pipe(wgsl.integrate, 'rice integrate'), pipe(wgsl.insert, 'rice insert'), pipe(wgsl.solve, 'rice solve'),
    pipe(wgsl.finish, 'rice finish'), pipe(wgsl.count, 'rice count'), pipe(wgsl.settle, 'rice settle'),
    pipe(wgsl.choose, 'rice choose'), pipe(wgsl.gatherDrawn, 'rice gather'), pipe(wgsl.patch, 'rice patch'),
  ])
  const gChoose = group(choose, 0, [P, S, bed, stats, list, drawn, V])
  const gPatch = group(patch, 0, [stats, list, drawn])
  const gGather = group(gatherDrawn, 0, [P, B, O, list, bed, bufferOf(position), bufferOf(before), bufferOf(rotation), drawnCount])
  const gIntegrate = group(integrate, 0, [P, Q, V, S, bed, frame])
  const gInsert = group(insert, 0, [P, S, count, items])
  const gSolve = group(solve, 0, [P, Q, S, count, items, bed, V, frame])
  const gFinish = group(finish, 0, [P, Q, V, S, stats, frame])
  const gCount = group(counting, 0, [P, S, stats, bed])
  const gSettle = group(settle, 0, [P, B, V, S, O, bed, stats, sites, frame])
  const tIntegrate = steps.map((b) => group(integrate, 1, [b]))
  const tSolve = steps.map((b) => group(solve, 1, [b]))
  const tFinish = steps.map((b) => group(finish, 1, [b]))

  const uniforms = new ArrayBuffer(FRAME_BYTES)
  const uf = new Float32Array(uniforms), uu = new Uint32Array(uniforms)
  const stepData = new Float32Array(4)
  const old: Collider[] = Array.from({ length: MAX_CAPS }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), ra: 0, rb: 0, q: new THREE.Quaternion() }))
  let known = 0
  let tick = 0
  let pending = 0

  const activity: Activity = {
    awake: 0, skin: 0, skinSpeed: 0, hits: 0, hitSpeed: 0, motion: 0, parked: 0, airborne: 0, riding: 0, carried: 0, clinging: 0, aloft: 0, owed: 0,
    map: new Int32Array(64), deposit: new Int32Array(GRID * GRID), fresh: false,
  }
  const staging = Array.from({ length: 4 }, () => ({ buffer: make(wgsl.STATS_READ * 4, MAP_READ | COPY_DST, 'rice readback'), busy: false }))

  const timed = device.features.has('timestamp-query')
  const querySet = timed ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null
  const queryBuffer = timed ? make(16, GPUBufferUsage.QUERY_RESOLVE | COPY_SRC, 'rice time') : null
  const queryRead = timed ? make(16, MAP_READ | COPY_DST, 'rice time read') : null
  let timing = false, reading = false
  let asleep = false
  const times: number[] = []

  const args = new Uint32Array(5)
  const api = {
    position, before, rotation, draw, activity, count: n,
    /** Indices in one grain. */
    indices: 0,
    raw: { device, P, V, S },
    /** Upload the bed as pairs of (height last frame, height now). */
    setBed(pairs: Float32Array) { device.queue.writeBuffer(bed, 0, pairs as Float32Array<ArrayBuffer>) },
    /** Fill these places, in the frame of collider 0, with grains that ride along until they surface. */
    fill(places: Float32Array, howMany: number) {
      if (howMany > 0) device.queue.writeBuffer(sites, 0, places as Float32Array<ArrayBuffer>, 0, howMany * 4)
      pending = howMany
    },
    /** Nothing has moved: the last picture still holds, and there is nothing to hear. */
    rest() {
      activity.awake = activity.skin = activity.skinSpeed = activity.hits = activity.hitSpeed = activity.motion = activity.airborne = 0
      asleep = true
      // The hand goes on moving meanwhile, and must not arrive all at once.
      known = 0
    },
    step(real: number, time: number, colliders: Collider[], o: { moving: boolean; cling: number; slick: number; settle: number; light: boolean; late: boolean; loose: boolean; lo: THREE.Vector3; hi: THREE.Vector3; giving: number; broke: boolean; at: THREE.Vector2 }) {
      tick++
      asleep = false
      const substeps = Math.min(MOST_STEPS, o.light ? 1 : Math.max(2, Math.round(real / STEP)))
      const solves = o.light ? 1 : SOLVES
      // Slower than thirty frames a second, rice falls a little slower too. Better that than wrong.
      const dt = Math.min(real, MOST_STEPS * STEP)
      const caps = Math.min(MAX_CAPS, colliders.length)
      uf[0] = dt; uf[1] = time; uf[2] = o.moving ? 1 : 0; uf[3] = Math.min(0.98, o.giving) + (o.broke ? 1 : 0)
      uf[4] = o.lo.x; uf[5] = o.lo.y; uf[6] = o.lo.z; uf[7] = o.at.x
      uf[8] = o.hi.x; uf[9] = o.hi.y; uf[10] = o.hi.z; uf[11] = o.at.y
      uu[12] = caps; uu[13] = pending; uu[14] = tick; uu[15] = (o.loose ? 1 : 0) | (o.late ? 2 : 0)
      uf[16] = o.cling; uf[17] = o.slick; uf[18] = o.settle
      uf[19] = activity.parked > 9000 ? 1 : 0
      for (let i = 0; i < caps; i++) {
        const c = colliders[i], p = old[i]
        if (known !== caps) { p.a.copy(c.a); p.b.copy(c.b); p.ra = c.ra; p.rb = c.rb; p.q.copy(c.q) }
        if (p.q.dot(c.q) < 0) c.q.set(-c.q.x, -c.q.y, -c.q.z, -c.q.w)
        const k = 20 + i * 24
        uf[k] = p.a.x; uf[k + 1] = p.a.y; uf[k + 2] = p.a.z; uf[k + 3] = p.ra
        uf[k + 4] = p.b.x; uf[k + 5] = p.b.y; uf[k + 6] = p.b.z; uf[k + 7] = p.rb
        uf[k + 8] = c.a.x; uf[k + 9] = c.a.y; uf[k + 10] = c.a.z; uf[k + 11] = c.ra
        uf[k + 12] = c.b.x; uf[k + 13] = c.b.y; uf[k + 14] = c.b.z; uf[k + 15] = c.rb
        uf[k + 16] = p.q.x; uf[k + 17] = p.q.y; uf[k + 18] = p.q.z; uf[k + 19] = p.q.w
        uf[k + 20] = c.q.x; uf[k + 21] = c.q.y; uf[k + 22] = c.q.z; uf[k + 23] = c.q.w
        p.a.copy(c.a); p.b.copy(c.b); p.ra = c.ra; p.rb = c.rb; p.q.copy(c.q)
      }
      known = caps
      pending = 0
      device.queue.writeBuffer(frame, 0, uniforms)
      args[0] = api.indices
      device.queue.writeBuffer(drawn, 0, args)
      for (let s = 0; s < substeps; s++) {
        stepData[0] = s / substeps; stepData[1] = (s + 1) / substeps; stepData[2] = dt / substeps; stepData[3] = s === substeps - 1 ? 1 : 0
        device.queue.writeBuffer(steps[s], 0, stepData)
      }
      const enc = device.createCommandEncoder({ label: 'rice' })
      const groups = COUNT / 64
      const wantTime = timing && querySet && !reading
      enc.clearBuffer(stats)
      for (let s = 0; s < substeps; s++) {
        const a = enc.beginComputePass(wantTime && s === 0 ? { timestampWrites: { querySet: querySet!, beginningOfPassWriteIndex: 0 } } : undefined)
        a.setPipeline(integrate); a.setBindGroup(0, gIntegrate); a.setBindGroup(1, tIntegrate[s]); a.dispatchWorkgroups(groups)
        a.end()
        enc.clearBuffer(count)
        const b = enc.beginComputePass()
        b.setPipeline(insert); b.setBindGroup(0, gInsert); b.dispatchWorkgroups(groups)
        b.setPipeline(solve); b.setBindGroup(0, gSolve); b.setBindGroup(1, tSolve[s])
        for (let k = 0; k < solves; k++) b.dispatchWorkgroups(groups)
        b.setPipeline(finish); b.setBindGroup(0, gFinish); b.setBindGroup(1, tFinish[s]); b.dispatchWorkgroups(groups)
        b.end()
      }
      const c = enc.beginComputePass()
      c.setPipeline(counting); c.setBindGroup(0, gCount); c.dispatchWorkgroups(groups)
      c.setPipeline(choose); c.setBindGroup(0, gChoose); c.dispatchWorkgroups(groups)
      c.setPipeline(patch); c.setBindGroup(0, gPatch); c.dispatchWorkgroups(SKIN / 64)
      c.end()
      enc.copyBufferToBuffer(drawn, 0, drawnCount, 0, 20)
      const e = enc.beginComputePass(wantTime ? { timestampWrites: { querySet: querySet!, endOfPassWriteIndex: 1 } } : undefined)
      e.setPipeline(gatherDrawn); e.setBindGroup(0, gGather); e.dispatchWorkgroups(DRAWN / 64)
      // Last, because it forgets where the grains came from, and the picture needs to know.
      e.setPipeline(settle); e.setBindGroup(0, gSettle); e.dispatchWorkgroups(groups)
      e.end()
      const free = staging.find((x) => !x.busy)
      if (free) { enc.copyBufferToBuffer(stats, 0, free.buffer, 0, wgsl.STATS_READ * 4); free.busy = true }
      if (wantTime) { enc.resolveQuerySet(querySet!, 0, 2, queryBuffer!, 0); enc.copyBufferToBuffer(queryBuffer!, 0, queryRead!, 0, 16); timing = false }
      device.queue.submit([enc.finish()])
      if (free) {
        free.buffer.mapAsync(GPUMapMode.READ).then(() => {
          read(new Int32Array(free.buffer.getMappedRange()), dt * 60)
          free.buffer.unmap()
          free.busy = false
        }, () => { free.busy = false })
      }
      if (wantTime) { reading = true; queryRead!.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigUint64Array(queryRead!.getMappedRange())
        times.push(Number(t[1] - t[0]) / 1e6)
        queryRead!.unmap()
        reading = false
      }, () => {}) }
    },
    /** Milliseconds of compute in one frame, low end of many. */
    async cost(frames = 40) {
      times.length = 0
      for (let i = 0; i < frames * 4 && times.length < frames; i++) { timing = true; await new Promise(requestAnimationFrame) }
      const s = times.slice().sort((a, b) => a - b)
      return s[Math.floor(s.length * 0.2)] ?? 0
    },
  }

  /** Counts are made per sixtieth of a second, so that a slow machine does not sound louder. */
  function read(a: Int32Array, per: number) {
    activity.awake = a[0]; activity.skin = a[2]; activity.skinSpeed = a[3] / 1000; activity.hits = a[4] / per; activity.hitSpeed = a[5] / 1000 / per
    activity.motion = a[6] / 1000; activity.parked = a[7]; activity.airborne = a[8]; activity.riding = a[10]; activity.carried = a[11]; activity.clinging = a[12]; activity.aloft = a[13]; activity.owed += a[14]
    activity.map.set(a.subarray(16, 80))
    const d = wgsl.STATS + GRID * GRID
    // Several readings may land between two frames of the bed, so they add up until it takes them.
    for (let i = 0; i < GRID * GRID; i++) activity.deposit[i] += a[d + i]
    activity.fresh = true
    if (asleep) api.rest()
  }

  return api
}
