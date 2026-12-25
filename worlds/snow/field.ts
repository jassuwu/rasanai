// What has been done to the snow. Three nested windows of it: millimetres around the feet, centimetres across
// the clearing, and one that covers the whole field. Each is a wrapping grid that scrolls with the walker, and
// everything that ever touched the snow today is kept as a short record, so it can be pressed again when it comes into range.
import * as THREE from 'three/webgpu'
import {
  Fn, If, Return, clamp, dot, exp, float, floor, fract, instanceIndex, int, ivec2, length, max, min, mix, sin, smoothstep, storage, texture,
  textureStore, uniform, vec2, vec4,
} from './tsl.ts'
import { SOLE_L, SOLE_W, soleTexture } from './sole.ts'

export const enum Kind { Boot = 0, Stroke = 1, Paw = 2, Bare = 3, Step = 4, Lump = 5 }

/** One thing pressed into the snow. Plain numbers, so thousands of them are cheap. */
export interface Mark {
  kind: Kind
  x: number; z: number; yaw: number
  /** Metres below the untouched surface at the deepest point. */
  depth: number
  /** Metres of snow pushed up around it. */
  rim: number
  /** 0 crisp .. 1 nearly gone under new flakes. */
  soft: number
  /** Boot: pitch of the sole. Stroke: x of the other end. */
  a: number
  /** Boot: which foot, -1 left, 1 right. Stroke: z of the other end. */
  b: number
  /** Boot: snow thrown ahead of the toe. Stroke: radius. */
  c: number
  /** Stroke: 0 round tip .. 1 flat palm. */
  d: number
  /** Only for ordering and ageing: server milliseconds. */
  t: number
  /** Changes the crumbs. */
  seed: number
}
export const mark = (m: Partial<Mark> & { kind: Kind; x: number; z: number }): Mark =>
  ({ yaw: 0, depth: 0.1, rim: 0, soft: 0, a: 0, b: 0, c: 0, d: 0, t: 0, seed: 0, ...m })
export const reachOf = (m: Mark) => (m.kind === Kind.Stroke || m.kind === Kind.Bare ? Math.hypot(m.a - m.x, m.b - m.z) / 2 + m.c + 0.09 : m.kind === Kind.Paw ? 0.09 : m.kind === Kind.Lump ? m.c + 0.05 : 0.34)

const VEC = 4
const MAX = 256
const hash2 = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))
const soft2 = (f: any) => f.mul(f).mul(f.mul(-2).add(3))
/** Value noise for a compute stage: no derivatives, no textures. */
const noise = Fn(([p]: any) => {
  const i = floor(p), f = soft2(fract(p))
  const q = i.mod(512)
  return mix(mix(hash2(q), hash2(q.add(vec2(1, 0))), f.x), mix(hash2(q.add(vec2(0, 1))), hash2(q.add(vec2(1, 1))), f.x), f.y)
})

export interface Level {
  n: number; texel: number; texture: THREE.StorageTexture
  /** World position of the middle of the window. */
  centre: { value: THREE.Vector2 }
  half: number
}

export interface Field {
  levels: Level[]
  /** Presses now and remembers it. */
  add(m: Mark): void
  /** Presses now, without remembering: a boot on its way down. */
  press(m: Mark[]): void
  /** Remembers without pressing (it has been pressed bit by bit already). */
  keep(m: Mark): void
  /** Many at once, before anyone looks. */
  fill(list: Mark[]): void
  /** Scrolls the windows, restores what comes into range. */
  follow(x: number, z: number): void
  readonly count: number
  marks: Mark[]
}

export function field(renderer: THREE.WebGPURenderer): Field {
  const backend = renderer.backend as any
  const records = new THREE.StorageBufferAttribute(MAX * VEC, 4)
  const rec = storage(records, 'vec4', MAX * VEC).toReadOnly()

  const make = (n: number, texel: number, still: boolean) => {
    const cells = storage(new THREE.StorageBufferAttribute(n * n, 2), 'vec2', n * n)
    const tex = new THREE.StorageTexture(n, n)
    tex.type = THREE.HalfFloatType
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    tex.mipmapsAutoUpdate = false
    tex.anisotropy = 4
    const patch = uniform(64, 'int')
    const strip = uniform(new THREE.Vector4()) // first cell x, z, size x, z
    const wrap = (c: any) => c.x.add(n * 256).mod(n).add(c.y.add(n * 256).mod(n).mul(n))
    const at = (c: any) => cells.element(wrap(c))

    /** The world cell this invocation is about, and the record it belongs to. */
    const where = (grow: number) => {
      const p = patch.add(grow)
      const i = int(instanceIndex)
      const r = i.div(p.mul(p)), j = i.mod(p.mul(p))
      const A = rec.element(r.mul(VEC)), D = rec.element(r.mul(VEC).add(3))
      const mid = vec2(A.x.add(D.x), A.y.add(D.y)) // D.xy is the offset from the anchor to the middle
      const c = ivec2(floor(mid.div(texel))).sub(p.div(2)).add(ivec2(j.mod(p), j.div(p)))
      return { r, c }
    }

    const press = Fn(() => {
      const { r, c } = where(0)
      const A = rec.element(r.mul(VEC)).toVar(), B = rec.element(r.mul(VEC).add(1)).toVar()
      const C = rec.element(r.mul(VEC).add(2)).toVar(), D = rec.element(r.mul(VEC).add(3)).toVar()
      const w = vec2(c).add(0.5).mul(texel).toVar()
      // C holds the clip window, so that a restored strip never presses its neighbours twice.
      If(w.x.lessThan(C.x).or(w.y.lessThan(C.y)).or(w.x.greaterThanEqual(C.z)).or(w.y.greaterThanEqual(C.w)), () => { Return() })
      const kindSeed = B.x.toVar()
      const kind = floor(kindSeed).toVar(), seed = fract(kindSeed).mul(64)
      const depth = B.y, rim = B.z, age = B.w
      const rel = w.sub(A.xy).toVar()
      // Crumbly edges: the wall breaks along grains and small slabs, not along a curve.
      const n1 = noise(w.mul(46).add(seed)).toVar(), n2 = noise(w.mul(130).add(seed.mul(3.1))).toVar(), n3 = noise(w.mul(21).add(seed.mul(1.7))).toVar()
      const crumble = n1.sub(0.5).mul(0.009).add(n2.sub(0.5).mul(0.004)).add(n3.sub(0.5).mul(0.006)).mul(float(1).sub(age.mul(0.7)))
      const wall = float(Math.max(0.0045, texel * 1.1)).add(age.mul(0.05)).toVar()
      const target = float(9).toVar() // the lowest the tool lets the snow stay
      const sd = float(9).toVar()
      const inside = float(0).toVar()
      const front = float(0).toVar()

      const boot = (fwd: any, sink: any, pitch: any, tread: any) => {
        const s = A.w, q = A.z // sin, cos of yaw
        const across = rel.x.mul(q).sub(rel.y.mul(s)), along = rel.x.mul(s).negate().sub(rel.y.mul(q)).sub(fwd)
        const uvw = vec2(across.mul(D.w).negate().div(SOLE_W).add(0.5), along.div(SOLE_L).add(0.5))
        const inBox = uvw.sub(0.5).abs()
        const over = max(inBox.sub(0.5), 0).mul(vec2(SOLE_W, SOLE_L)).length()
        const t: any = texture(soleTexture, clamp(uvw, 0.004, 0.996)).level(0)
        const d = t.x.add(over).add(crumble)
        // the ball of the foot digs, the toe curls up
        const lift = along.mul(pitch).add(smoothstep(0.09, 0.17, along).mul(0.016)).add(smoothstep(-0.12, -0.16, along).mul(0.007))
        const groove = t.y.mul(0.0085).mul(tread).mul(float(1).sub(age.mul(3)).max(0))
        const low = sink.negate().add(lift).add(groove)
        const lean = smoothstep(0, 1, d.add(wall.mul(0.15)).div(wall.add(sink.mul(0.1))))
        const ht = mix(low, 0.004, lean)
        const better = ht.lessThan(target)
        target.assign(better.select(ht, target))
        sd.assign(min(sd, d))
        inside.assign(max(inside, float(1).sub(lean).mul(smoothstep(0.004, -0.02, low))))
        front.assign(max(front, smoothstep(0.02, 0.2, along)))
      }

      If(kind.equal(Kind.Boot), () => {
        boot(float(0), depth, D.z, float(1))
      }).ElseIf(kind.equal(Kind.Step), () => {
        // A whole step at once: in heel first, flat, out over the toe.
        const go = D.z
        boot(go.mul(-0.05), depth.mul(0.38), float(0.3), float(0))
        boot(go.mul(-0.022), depth.mul(0.78), float(0.12), float(0))
        boot(go.mul(0.05), depth.mul(0.42), float(-0.52), float(0))
        boot(go.mul(0.016), depth.mul(0.9), float(-0.2), float(0))
        boot(float(0), depth, float(0), float(1))
      }).ElseIf(kind.equal(Kind.Paw), () => {
        const s = A.w, q = A.z
        const p = vec2(rel.x.mul(q).sub(rel.y.mul(s)), rel.x.mul(s).negate().sub(rel.y.mul(q))).toVar()
        const blob = (x: number, z: number, a: number, b: number) => length(p.sub(vec2(x, z)).div(vec2(a, b))).sub(1).mul(Math.min(a, b))
        const d = min(blob(0, -0.012, 0.0135, 0.0105), min(min(blob(-0.0145, 0.004, 0.0062, 0.009), blob(0.0145, 0.004, 0.0062, 0.009)), min(blob(-0.0062, 0.019, 0.006, 0.0095), blob(0.0062, 0.019, 0.006, 0.0095))))
        // the leg comes down through the powder at a slant and leaves a shaft around the pads
        const shaft = blob(0, -0.004, 0.026, 0.036)
        const a = smoothstep(0, wall.mul(1.6), d.add(crumble.mul(0.3))), b = smoothstep(-0.004, wall.add(0.008), shaft.add(crumble.mul(0.7)))
        target.assign(min(mix(depth.negate(), 0.004, a), mix(depth.mul(-0.72), 0.004, b)))
        sd.assign(shaft)
        inside.assign(float(1).sub(b).mul(0.7))
      }).Else(() => {
        // Stroke, Bare, Lump: a capsule from the anchor to a second point.
        const e = D.zw, l2 = dot(e, e).max(1e-6)
        const k = clamp(dot(rel, e).div(l2), 0, 1)
        const rad = A.z, flat = A.w
        const off = length(rel.sub(e.mul(k)))
        const rough = kind.equal(Kind.Bare).select(n3.sub(0.5).mul(0.07).add(noise(w.mul(7).add(seed)).sub(0.5).mul(0.12)), 0)
        const d = off.sub(rad).add(crumble.mul(kind.equal(Kind.Lump).select(2.2, 0.7))).add(rough).toVar()
        const bowl = float(1).sub(clamp(off.div(rad), 0, 1).pow(2)).max(0).sqrt()
        const body = mix(bowl, float(1), flat)
        const ht = mix(depth.negate().mul(body), 0.004, smoothstep(wall.mul(-0.4), wall.add(kind.equal(Kind.Bare).select(0.03, 0)), d))
        target.assign(ht)
        sd.assign(d)
        inside.assign(smoothstep(0.004, -0.006, d))
        If(kind.equal(Kind.Lump), () => {
          If(d.greaterThan(0.004), () => { Return() })
          const now = at(c).toVar()
          at(c).assign(vec2(now.x.add(bowl.mul(depth).mul(n1.mul(0.7).add(0.6)).mul(smoothstep(0.004, -0.006, d))), now.y))
          Return()
        })
      })

      // Outside its own reach a mark must not touch a cell: somebody else in this batch may be writing it.
      const reach = kind.equal(Kind.Stroke).select(0.045, kind.equal(Kind.Bare).select(0.09, kind.equal(Kind.Paw).select(0.05, 0.1))).max(texel * 1.5)
      If(sd.greaterThan(reach), () => { Return() })
      const now = at(c).toVar()
      const h = now.x.toVar(), packed = now.y.toVar()
      const cut = target.lessThan(h).and(sd.lessThan(wall.mul(1.3).add(depth.mul(0.12)).add(0.004)))
      h.assign(cut.select(target, h))
      const bare = kind.equal(Kind.Bare).select(2, 1)
      packed.assign(max(packed, inside.mul(bare).mul(float(1).sub(age.mul(0.8)))))
      // Displaced snow has to go somewhere: a low swell, with slabs of crust standing in it.
      const ring = exp(sd.sub(0.012).div(0.026).pow(2).negate()).mul(smoothstep(-0.002, 0.008, sd))
      const slabs = smoothstep(0.52, 0.66, noise(w.mul(58).add(seed.mul(7.3)))).mul(0.55).add(smoothstep(0.55, 0.7, noise(w.mul(27).add(seed.mul(2.3)))).mul(0.65))
      const skirt = exp(sd.max(0).div(0.05).negate()).mul(smoothstep(-0.002, 0.012, sd)).mul(0.3).mul(float(1).sub(smoothstep(reach.mul(0.55), reach, sd)))
      h.addAssign(rim.mul(ring.mul(slabs.add(0.35)).add(skirt)).mul(float(1).sub(age.mul(0.6))))
      // Kicked out ahead of the toe: separate crumbs that land where they land.
      const thrown = C.x.mul(0).add(D.z).mul(kind.equal(Kind.Step).select(1, 0))
      const bits = smoothstep(0.74, 0.82, noise(w.mul(74).add(seed.mul(5.9)))).mul(exp(sd.max(0).div(0.055).negate())).mul(smoothstep(0.004, 0.012, sd)).mul(front)
      h.addAssign(bits.mul(thrown).mul(0.011).mul(float(1).sub(age)))
      at(c).assign(vec2(h, packed))
    })().computeKernel([64])

    const publishAt = (c: any) => {
      const m = at(c)
      const l = at(c.add(ivec2(-1, 0))).x, r2 = at(c.add(ivec2(1, 0))).x, u = at(c.add(ivec2(0, -1))).x, d = at(c.add(ivec2(0, 1))).x
      const g = vec2(r2.sub(l), d.sub(u)).div(2 * texel)
      textureStore(tex, ivec2(c.x.add(n * 256).mod(n), c.y.add(n * 256).mod(n)), vec4(m.x, m.y, g)).toWriteOnly()
    }
    const publish = Fn(() => { publishAt(where(2).c) })().computeKernel([64])
    const clear = Fn(() => {
      const i = int(instanceIndex), sx = int(strip.z)
      const c = ivec2(int(strip.x).add(i.mod(sx)), int(strip.y).add(i.div(sx)))
      at(c).assign(vec2(0))
    })().computeKernel([64])
    const publishStrip = Fn(() => {
      const i = int(instanceIndex), sx = int(strip.z)
      publishAt(ivec2(int(strip.x).add(i.mod(sx)), int(strip.y).add(i.div(sx))))
    })().computeKernel([64])

    const level = {
      n, texel, texture: tex, centre: uniform(new THREE.Vector2()), half: (n * texel) / 2,
      still, patch, strip, press, publish, clear, publishStrip, ox: NaN, oz: NaN, dirty: true,
    }
    return level
  }
  type Full = ReturnType<typeof make>
  const levels: Full[] = [make(2048, 0.005, false), make(1024, 0.032, false), make(2048, 0.075, true)]

  const dispatch = (node: any, count: number) => {
    const groups = Math.ceil(count / 64), wide = Math.min(groups, 65535)
    renderer.compute(node, [wide, Math.ceil(groups / wide), 1] as any)
  }

  // ---------- the book of everything that happened, by square metre

  const marks: Mark[] = []
  const TILE = 1
  const book = new Map<number, Mark[]>()
  const key = (i: number, j: number) => (i + 512) * 1024 + (j + 512)
  function keep(m: Mark) {
    marks.push(m)
    const r = reachOf(m), mx = m.kind === Kind.Stroke || m.kind === Kind.Bare ? (m.x + m.a) / 2 : m.x, mz = m.kind === Kind.Stroke || m.kind === Kind.Bare ? (m.z + m.b) / 2 : m.z
    for (let i = Math.floor((mx - r) / TILE); i <= Math.floor((mx + r) / TILE); i++) for (let j = Math.floor((mz - r) / TILE); j <= Math.floor((mz + r) / TILE); j++) {
      const k = key(i, j)
      const list = book.get(k)
      if (list) list.push(m); else book.set(k, [m])
    }
  }
  const found = new Set<Mark>()
  function within(x0: number, z0: number, x1: number, z1: number) {
    found.clear()
    for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) {
      const list = book.get(key(i, j))
      if (list) for (const m of list) found.add(m)
    }
    return [...found].sort((a, b) => a.t - b.t)
  }

  function write(i: number, m: Mark, x0: number, z0: number, x1: number, z1: number) {
    const f = records.array as Float32Array, o = i * VEC * 4
    const line = m.kind === Kind.Stroke || m.kind === Kind.Bare || m.kind === Kind.Lump
    const ex = line && m.kind !== Kind.Lump ? m.a - m.x : 0, ez = line && m.kind !== Kind.Lump ? m.b - m.z : 0
    f[o] = m.x; f[o + 1] = m.z
    f[o + 2] = line ? m.c : Math.cos(m.yaw); f[o + 3] = line ? m.d : Math.sin(m.yaw)
    f[o + 4] = m.kind + ((m.seed * 0.137) % 0.9) + 0.02; f[o + 5] = m.depth * (1 - m.soft * 0.72); f[o + 6] = m.rim; f[o + 7] = m.soft
    f[o + 8] = x0; f[o + 9] = z0; f[o + 10] = x1; f[o + 11] = z1
    f[o + 12] = ex / 2; f[o + 13] = ez / 2
    if (line) { f[o + 14] = ex; f[o + 15] = ez } else { f[o + 14] = m.kind === Kind.Boot ? Math.tan(m.a) : m.c; f[o + 15] = m.b < 0 ? 1 : -1 }
  }

  // Cells are read, changed and written back, so two marks that touch the same snow must not be in the same dispatch.
  // Each gets a layer above everything earlier that it overlaps; strokes do not mind their order among themselves.
  const effect = (m: Mark) => (m.kind === Kind.Stroke ? m.c + 0.05 : m.kind === Kind.Bare ? m.c + 0.17 : m.kind === Kind.Lump ? m.c + 0.02 : m.kind === Kind.Paw ? 0.095 : 0.3)
  const isLine = (m: Mark) => m.kind === Kind.Stroke || m.kind === Kind.Bare
  const CELL = 0.4
  interface Item { m: Mark; x: number; z: number; r: number; layer: number; size: number }
  function layered(l: Full, list: Mark[]): Item[] {
    const grid = new Map<number, Item[]>(), out: Item[] = []
    const pad = l.texel * 2
    for (const m of list) {
      const line = isLine(m), x = line ? (m.x + m.a) / 2 : m.x, z = line ? (m.z + m.b) / 2 : m.z, r = (line ? Math.hypot(m.a - m.x, m.b - m.z) / 2 : 0) + effect(m) + pad
      const it: Item = { m, x, z, r, layer: 0, size: patchFor(m, l) }
      const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL)
      let floor = 0
      const taken = new Set<number>()
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = (i + 2048) * 4096 + j + 2048, c = grid.get(k)
        if (!c) { grid.set(k, [it]); continue }
        for (const q of c) if (q !== it && Math.hypot(q.x - x, q.z - z) < q.r + r) { if (line && isLine(q.m)) taken.add(q.layer); else floor = Math.max(floor, q.layer + 1) }
        c.push(it)
      }
      it.layer = floor
      while (taken.has(it.layer)) it.layer++
      out.push(it)
    }
    return out.sort((a, b) => a.layer - b.layer || a.size - b.size)
  }

  /** Presses a list into one window. Each batch shares a layer and a patch size. */
  function pressInto(l: Full, list: Mark[], x0: number, z0: number, x1: number, z1: number, publishing = true) {
    if (list.length < 4) { // boots on their way down, every frame
      for (const m of list) {
        const size = patchFor(m, l)
        write(0, m, x0, z0, x1, z1)
        records.needsUpdate = true
        l.patch.value = size
        dispatch(l.press, size * size)
        if (publishing) dispatch(l.publish, (size + 2) * (size + 2))
        l.dirty = true
      }
      return
    }
    const items = layered(l, list)
    for (let from = 0; from < items.length;) {
      const { size, layer } = items[from]
      let n = 0
      const cap = Math.max(1, Math.min(MAX, Math.floor(6e6 / (size * size))))
      while (n < cap && from + n < items.length && items[from + n].size === size && items[from + n].layer === layer) { write(n, items[from + n].m, x0, z0, x1, z1); n++ }
      records.needsUpdate = true
      l.patch.value = size
      dispatch(l.press, n * size * size)
      if (publishing) dispatch(l.publish, n * (size + 2) * (size + 2))
      from += n
      l.dirty = true
    }
  }
  const SIZES = [16, 32, 64, 128, 160, 224, 320, 448, 640]
  function patchFor(m: Mark, l: Full) {
    const need = (reachOf(m) * 2) / l.texel + 4
    for (const s of SIZES) if (s >= need) return s
    return 640
  }

  function strip(l: Full, x: number, z: number, w: number, h: number, bare = false) {
    if (w <= 0 || h <= 0) return
    ;(l.strip.value as THREE.Vector4).set(x, z, w, h)
    dispatch(l.clear, w * h)
    const x0 = x * l.texel, z0 = z * l.texel, x1 = (x + w) * l.texel, z1 = (z + h) * l.texel
    if (!bare) pressInto(l, within(x0 - 0.4, z0 - 0.4, x1 + 0.4, z1 + 0.4), x0, z0, x1, z1, false)
    ;(l.strip.value as THREE.Vector4).set(x - 1, z - 1, w + 2, h + 2)
    dispatch(l.publishStrip, (w + 2) * (h + 2))
    l.dirty = true
  }

  const CHUNK = 32
  function follow(x: number, z: number) {
    for (const l of levels) {
      const cx = l.still ? 0 : Math.round(x / l.texel / CHUNK) * CHUNK, cz = l.still ? 0 : Math.round(z / l.texel / CHUNK) * CHUNK
      const h = l.n / 2
      if (Number.isNaN(l.ox) || Math.abs(cx - l.ox) >= l.n || Math.abs(cz - l.oz) >= l.n) strip(l, cx - h, cz - h, l.n, l.n)
      else {
        const dx = cx - l.ox, dz = cz - l.oz
        if (dx > 0) strip(l, l.ox + h, cz - h, dx, l.n)
        if (dx < 0) strip(l, cx - h, cz - h, -dx, l.n)
        // the part of the new rows that the new columns did not already cover
        const x0 = dx > 0 ? cx - h : cx - h - Math.min(0, dx), w = l.n - Math.abs(dx)
        if (dz > 0) strip(l, x0, l.oz + h, w, dz)
        if (dz < 0) strip(l, x0, cz - h, w, -dz)
      }
      l.ox = cx; l.oz = cz
      l.centre.value.set(cx * l.texel, cz * l.texel)
      if (l.dirty) { l.dirty = false; if (backend.get(tex(l)).texture) backend.generateMipmaps(tex(l)) }
    }
  }
  const tex = (l: Full) => l.texture

  const all = (list: Mark[]) => {
    for (const l of levels) {
      if (Number.isNaN(l.ox)) continue
      const h = l.n / 2
      pressInto(l, list, (l.ox - h) * l.texel, (l.oz - h) * l.texel, (l.ox + h) * l.texel, (l.oz + h) * l.texel)
    }
  }
  return {
    levels, marks,
    get count() { return marks.length },
    add(m) { keep(m); all([m]) },
    press(list) { all(list) },
    keep,
    fill(list) { for (const m of list) keep(m); for (const l of levels) l.ox = NaN },
    follow,
  }
}
