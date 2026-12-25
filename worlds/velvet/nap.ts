import * as THREE from 'three/webgpu'
import { Fn, abs, attribute, clamp, cos, dot, exp, float, floor, fract, length, max, min, mix, normalize, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec4 } from 'three/tsl'
import { random, smooth } from '@core/feel'
import { ATLAS, noise2, type Sheet } from './sofa'

/**
 * The pile. One big texture over all the cloth holds, for every half millimetre, which way the fibres lean and how
 * far (rg, cloth space, length 0 upright .. 1 flat). Nothing here is a colour. Strokes are swept capsules, so a fast
 * hand never leaves dots, and the list of capsules is what gets saved: a few bytes each, replayed at full sharpness.
 */
export type Mark = 'pad' | 'nail' | 'palm' | 'print'
const KINDS: Mark[] = ['pad', 'nail', 'palm', 'print']
const BATCH = 4096
const KEEP = 60000
const FIELDS = 8
/** Seconds for a dent a palm has left to lose two thirds of its depth. */
const LINGER = 22

/** Tiling cloth grain. rg: every fibre's own small disagreement; b: tufts a few millimetres wide; a: fibre brightness. */
export const GRAIN = 0.34 // metres per tile
export function grain(size = 1024) {
  const r = random('grain')
  const layer = (cells: number) => {
    const n = Math.max(2, Math.round(cells)), g = Float32Array.from({ length: n * n }, () => r() * 2 - 1)
    return (x: number, y: number) => {
      const fx = (x / size) * n, fy = (y / size) * n, i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j
      const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n
      return (g[j * n + i] * (1 - u) + g[j * n + i1] * u) * (1 - v) + (g[j1 * n + i] * (1 - u) + g[j1 * n + i1] * u) * v
    }
  }
  const x1 = layer(size * 0.62), y1 = layer(size * 0.62), x2 = layer(size / 6), y2 = layer(size / 6)
  const c1 = layer(GRAIN / 0.0042), c2 = layer(GRAIN / 0.0021), c3 = layer(GRAIN / 0.011), w = layer(size)
  const data = new Uint8Array(size * size * 4)
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)))
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 4) {
    data[k] = byte(x1(x, y) * 0.7 + x2(x, y) * 0.5)
    data[k + 1] = byte(y1(x, y) * 0.7 + y2(x, y) * 0.5)
    data[k + 2] = byte((c1(x, y) * 0.5 + c2(x, y) * 0.35 + c3(x, y) * 0.2) * 1.25)
    data[k + 3] = byte(w(x, y) * 0.75 + x1(y, x) * 0.4)
  }
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

const clipFrom = (p: any) => vec4(p.x.mul(2).sub(1), float(1).sub(p.y.mul(2)), 0, 1)

/** The lean is kept as bytes around one half: strokes blend by alpha, and only four-channel targets have one. */
export const leanOf = (c: any) => c.rg.mul(255 / 127).sub(128 / 127)
const pack = (v: any) => v.mul(127 / 255).add(128 / 255)

function target(size: number, mips: boolean) {
  const t = new THREE.RenderTarget(size, size, mips
    ? { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true }
    : { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false })
  t.texture.colorSpace = THREE.NoColorSpace
  t.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  t.texture.magFilter = THREE.LinearFilter
  t.texture.anisotropy = mips ? 8 : 1
  return t
}

/**
 * Where a flat right hand touches: four fingers, the pads under them, the heel, the thumb. Below 1 is contact.
 * Metres from the middle of the palm, x across the hand toward the little finger, y toward the fingertips.
 */
const PARTS: [number, number, number, number, number][] = [
  [-0.03, 0.05, -0.037, 0.115, 0.0088], [-0.0095, 0.054, -0.0105, 0.13, 0.009], [0.011, 0.051, 0.0145, 0.121, 0.0085],
  [0.03, 0.043, 0.0395, 0.097, 0.0076], [-0.028, 0.033, 0.03, 0.026, 0.0135], [-0.024, -0.032, 0.024, -0.034, 0.021],
  [0.03, 0.01, 0.031, -0.02, 0.012], [-0.048, -0.006, -0.078, 0.034, 0.0092],
]
function foot(from: any, ab: any, heading: any, scale: any) {
  const c = cos(heading), n = sin(heading)
  let best: any = float(9)
  // The hand moves less than a finger's width in a frame, so three looks along the way are a sweep.
  for (const k of [0, 0.5, 1]) {
    const o = from.sub(ab.mul(k)).div(scale)
    const x = o.x.mul(c).add(o.y.mul(n)), y = o.y.mul(c).sub(o.x.mul(n))
    for (const [ax, ay, bx, by, r] of PARTS) {
      const px = x.sub(ax), py = y.sub(ay), dx = bx - ax, dy = by - ay
      const h = clamp(px.mul(dx).add(py.mul(dy)).div(dx * dx + dy * dy), 0, 1)
      best = min(best, length(vec2(px.sub(h.mul(dx)), py.sub(h.mul(dy)))).div(r))
    }
  }
  return best
}
export const HAND_REACH = 0.15

export type Nap = ReturnType<typeof nap>

export function nap(renderer: THREE.WebGPURenderer, sheets: Sheet[], noise: THREE.Texture, size: number) {
  const field = target(size, true)
  const dent = target(512, false)
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  // ---------- the lie of the cloth before anyone touched it

  const first = new THREE.Scene()
  {
    // Drawn on the processor once: thirty years of sitting is easier to describe in words than in shader code.
    const n = 384, data = new Float32Array(n * n * 4)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * ATLAS, v = ((j + 0.5) / n) * ATLAS, k = (j * n + i) * 4
      let near = sheets[0], best = 1e9
      for (const s of sheets) {
        const d = Math.max(s.u - u, u - s.u - s.w, s.v - v, v - s.v - s.h)
        if (d < best) { best = d; near = s }
      }
      const [x, y] = rest(near, u - near.u, v - near.v)
      data[k] = x; data[k + 1] = y; data[k + 3] = 1
    }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.FloatType)
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.needsUpdate = true
    const m = new THREE.NodeMaterial()
    m.depthTest = m.depthWrite = false
    m.vertexNode = clipFrom(uv())
    m.fragmentNode = Fn(() => vec4(pack((texture(t, uv()) as any).rg), 0, 1))()
    first.add(quad(m))
  }

  // ---------- strokes

  const A = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4)
  const B = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4)
  A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage)
  const strokes = new THREE.Scene()
  const bed = quadGeometry()
  bed.setAttribute('ends', A); bed.setAttribute('how', B)
  {
    const m = new THREE.NodeMaterial()
    m.depthTest = m.depthWrite = false
    m.transparent = true
    const ends = attribute('ends', 'vec4') as any, how = attribute('how', 'vec4') as any
    const place = Fn(() => {
      const r = floor(how.w).greaterThan(1.5).select(how.x.mul(HAND_REACH), how.x.mul(1.25))
      const lo = ends.xy.min(ends.zw).sub(r), hi = ends.xy.max(ends.zw).add(r)
      return mix(lo, hi, uv())
    })()
    const p = varying(place, 'vCloth') as any
    const e = varying(ends, 'vEnds') as any, w = varying(how, 'vHow') as any
    m.vertexNode = clipFrom((place as any).div(ATLAS))
    m.fragmentNode = Fn(() => {
      const a = e.xy, ab = e.zw.sub(e.xy)
      const len = max(length(ab), 1e-6).toVar()
      const dir = ab.div(len).toVar()
      const along = dot(p.sub(a), dir).toVar()
      const q = p.sub(a).sub(dir.mul(clamp(along, 0, len)))
      const r = w.x
      const side = dot(q, vec2(dir.y.negate(), dir.x)).div(r).toVar()
      const g = (texture(noise, p.div(GRAIN)) as any).level(0)
      const g2 = (texture(noise, p.div(GRAIN * 0.43).yx) as any).level(0)
      const kind = floor(w.w)
      const heading = fract(w.w).sub(0.01).mul(Math.PI * 2 / 0.98)
      const isNail = kind.greaterThan(0.5).and(kind.lessThan(1.5))
      const isPrint = kind.greaterThan(2.5) as any
      const ragged = g.b.sub(0.5).mul(0.17).add(g2.a.sub(0.5).mul(0.1)).mul(isNail.select(0.7, 1))
      const hand = kind.greaterThan(1.5) as any
      const d = hand.select(foot(p.sub(a), ab, heading, r), length(q).div(r)).add(ragged).toVar()
      // A pad is firm to its edge; a palm fades out because its edge barely touches.
      const inner = hand.select(0.3, 0.74)
      const shape = float(1).sub(smoothstep(inner, 1.04, d)).toVar()
      // The front of the finger has not finished its work yet, and neither had the back when it landed.
      const beyond = max(along.sub(len), along.negate()).max(0).div(r)
      shape.mulAssign(hand.select(1, float(1).sub(smoothstep(0.05, 0.95, beyond.add(ragged)).mul(0.85))))
      const amount = shape.mul(w.y).min(0.995)
      const cover = isPrint.select(amount, float(1).sub(pow(float(1).sub(amount), max(len.div(hand.select(0.012, r)).mul(1.5), 0.02))))
      // Cloth is pushed aside at the edges of the track, like water off a bow.
      const push = side.mul(smoothstep(0.42, 1, abs(side))).mul(hand.select(0, isNail.select(0.75, 1.05)))
      const messy = g.rg.sub(0.5).mul(0.07)
      // and no fingertip is smooth: its ridges leave long faint streaks that follow it round every bend
      const run = p.x.add(p.y).mul(0.55)
      const streak = (texture(noise, vec2(side.mul(0.052), run)) as any).level(0).b.sub(0.5).add((texture(noise, vec2(side.mul(0.11).add(0.37), run.mul(1.7))) as any).level(0).b.sub(0.5).mul(0.7)).mul(hand.select(0.35, isNail.select(0, 1))).toVar()
      const point = vec2(sin(heading).negate(), cos(heading))
      const lie = normalize(isPrint.select(point, dir).add(vec2(dir.y.negate(), dir.x).mul(push.add(streak.mul(0.5)))).add(messy.mul(isPrint.select(2.2, 1))))
      return vec4(pack(lie.mul(w.z).mul(g.a.sub(0.5).mul(0.05).add(streak.mul(0.3)).add(1)).clamp(-1, 1)), 0, cover)
    })()
    m.side = THREE.DoubleSide
    const mesh = new THREE.Mesh(bed, m)
    mesh.frustumCulled = false
    strokes.add(mesh)
  }

  // ---------- foam

  const fade = new THREE.Scene()
  const uFade = uniform(new THREE.Vector3(1, 1, 1))
  {
    const m = new THREE.NodeMaterial()
    m.depthTest = m.depthWrite = false
    m.transparent = true
    m.blending = THREE.CustomBlending
    m.blendSrc = THREE.ZeroFactor
    m.blendDst = THREE.SrcColorFactor
    m.blendSrcAlpha = THREE.ZeroFactor
    m.blendDstAlpha = THREE.OneFactor
    m.vertexNode = clipFrom(uv())
    m.fragmentNode = vec4(uFade as any, 1)
    fade.add(quad(m))
  }
  const C = new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4), D = new THREE.InstancedBufferAttribute(new Float32Array(16), 1)
  C.setUsage(THREE.DynamicDrawUsage); D.setUsage(THREE.DynamicDrawUsage)
  const pits = quadGeometry()
  pits.setAttribute('pit', C); pits.setAttribute('hand', D)
  const press = new THREE.Scene()
  {
    const m = new THREE.NodeMaterial()
    m.depthTest = m.depthWrite = false
    m.transparent = true
    m.blending = THREE.CustomBlending
    m.blendEquation = THREE.MaxEquation
    m.blendSrc = m.blendDst = THREE.OneFactor
    const pit = attribute('pit', 'vec4') as any, whole = varying(attribute('hand', 'float') as any, 'vPitHand') as any
    const place = Fn(() => pit.xy.add(uv().sub(0.5).mul(pit.z.mul(7))))() as any
    const p = varying(place, 'vPit') as any, k = varying(pit, 'vPitHow') as any
    m.vertexNode = clipFrom((place as any).div(ATLAS))
    m.fragmentNode = Fn(() => {
      const d = length(p.sub(k.xy)).div(k.z)
      // Flat under the finger, then the slow slope of cloth pulled down over foam.
      const v = exp(d.mul(d).mul(-0.75)).mul(0.62).add(exp(d.mul(-1.15)).mul(0.38)).mul(float(1).sub(smoothstep(2.4, 3.4, d))).mul(k.w)
      // or a hand that has lain there a while, and what it leaves
      const h = foot(p.sub(k.xy), vec2(0), whole, 1), lain = float(1).sub(smoothstep(0.1, 2.3, h)).mul(k.w)
      return whole.lessThan(9).select((vec4 as any)(0, 0, lain, 1), (vec4 as any)(v, v, 0, 1))
    })()
    m.side = THREE.DoubleSide
    const mesh = new THREE.Mesh(pits, m)
    mesh.frustumCulled = false
    press.add(mesh)
  }

  // ---------- what the hand can feel: a coarse copy on this side, for sound and drag

  const N = 210
  const felt = new Float32Array(N * N * 2)
  const seed = () => {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i + 0.5) * (ATLAS / N), v = (j + 0.5) * (ATLAS / N)
      const s = sheets.find((s) => u >= s.u && u <= s.u + s.w && v >= s.v && v <= s.v + s.h)
      const [x, y] = s ? rest(s, u - s.u, v - s.v) : [0, 0]
      felt[(j * N + i) * 2] = x; felt[(j * N + i) * 2 + 1] = y
    }
  }

  const log = new Uint16Array(KEEP * FIELDS)
  let logged = 0
  let head = 0
  let pending = 0
  let pitCount = 0
  let fresh = true
  let wet = 0, slow = 0, owed = 0
  const saved = { target: null as any, auto: true }

  function put(ax: number, ay: number, bx: number, by: number, r: number, strength: number, lean: number, kind: number) {
    if (pending >= BATCH) flush()
    const k = pending * 4, a = A.array as Float32Array, b = B.array as Float32Array
    a[k] = ax; a[k + 1] = ay; a[k + 2] = bx; a[k + 3] = by
    b[k] = r; b[k + 1] = strength; b[k + 2] = lean; b[k + 3] = kind
    pending++
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy)
    if (l < 1e-6) return
    const steps = Math.min(200, Math.ceil(l / (ATLAS / N)))
    for (let i = 1; i <= steps; i++) {
      const c = Math.floor(((ax + (dx * i) / steps) / ATLAS) * N), d = Math.floor(((ay + (dy * i) / steps) / ATLAS) * N)
      if (c < 0 || d < 0 || c >= N || d >= N) continue
      const q = (d * N + c) * 2, w = kind >= 2 ? strength : Math.min(1, strength * (r / 0.007) * 0.8)
      felt[q] += ((dx / l) * lean - felt[q]) * w; felt[q + 1] += ((dy / l) * lean - felt[q + 1]) * w
    }
  }

  const begin = (t: THREE.RenderTarget) => { saved.target = renderer.getRenderTarget(); saved.auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(t) }
  const end = () => { renderer.setRenderTarget(saved.target); renderer.autoClear = saved.auto }

  function flush() {
    if (!pending) return
    A.needsUpdate = B.needsUpdate = true
    bed.instanceCount = pending
    begin(field); renderer.render(strokes, eye); end()
    pending = 0
  }

  return {
    field: field.texture, dent: dent.texture, size,
    get count() { return logged },
    /** Lays the pile along a -> b, in metres on this sheet. For a whole hand `r` is its scale and `heading` where the fingers point. `keep` false for what will be drawn over in a moment. */
    stroke(s: Sheet, as: number, at: number, bs: number, bt: number, r: number, strength: number, lean: number, kind: Mark, heading = 0, keep = true) {
      const k = KINDS.indexOf(kind) + 0.01 + (((heading / (Math.PI * 2)) % 1 + 1) % 1) * 0.98
      const ax = s.u + as, ay = s.v + at, bx = s.u + bs, by = s.v + bt
      put(ax, ay, bx, by, r, strength, lean, k)
      if (!keep) return
      const q = head * FIELDS, m = 65535 / ATLAS
      log[q] = ax * m; log[q + 1] = ay * m; log[q + 2] = bx * m; log[q + 3] = by * m
      log[q + 4] = r * (k >= 2 ? 1e4 : 1e6); log[q + 5] = strength * 65535; log[q + 6] = lean * 65535; log[q + 7] = k * 8192
      head = (head + 1) % KEEP
      logged = Math.min(KEEP, logged + 1)
    },
    dentAt(s: Sheet, u: number, v: number, r: number, depth: number) {
      if (pitCount >= 16 || depth < 1e-5) return
      const a = C.array as Float32Array, k = pitCount++ * 4
      a[k] = s.u + u; a[k + 1] = s.v + v; a[k + 2] = r; a[k + 3] = depth
      D.array[pitCount - 1] = 9
      wet = 6
    },
    /** Where a palm lay, fingers toward `heading`: the foam under it takes a minute to come back. */
    lay(s: Sheet, u: number, v: number, depth: number, heading: number) {
      if (pitCount >= 16) return
      const a = C.array as Float32Array, k = pitCount++ * 4
      a[k] = s.u + u; a[k + 1] = s.v + v; a[k + 2] = 0.05; a[k + 3] = depth
      D.array[pitCount - 1] = heading
      wet = Math.max(wet, 0.5); slow = LINGER * 4.5
    },
    /** -1 against the pile .. 1 with it, scaled by how far it leans there. */
    grainAt(s: Sheet, u: number, v: number, dx: number, dy: number) {
      const c = Math.floor(((s.u + u) / ATLAS) * N), d = Math.floor(((s.v + v) / ATLAS) * N), l = Math.hypot(dx, dy)
      if (l < 1e-6 || c < 0 || d < 0 || c >= N || d >= N) return 0
      const q = (d * N + c) * 2
      return (felt[q] * dx + felt[q + 1] * dy) / l
    },
    step(dt: number) {
      if (fresh) { fresh = false; seed(); begin(field); renderer.render(first, eye); end(); begin(dent); renderer.setClearColor(0, 0); renderer.clear(true, false, false); end() }
      flush()
      wet -= dt; slow -= dt
      if (slow > 0) owed += dt
      // The slow one goes in steps a quarter of a second long: less than that is less than the texture can tell apart.
      const due = owed > 0.25
      if (wet > 0 || due) {
        ;(uFade as any).value.set(Math.exp(-dt / 0.085), Math.exp(-dt / 0.95), due ? Math.exp(-owed / LINGER) : 1)
        if (due) owed = 0
        begin(dent)
        renderer.render(fade, eye)
        if (pitCount) { C.needsUpdate = D.needsUpdate = true; pits.instanceCount = pitCount; renderer.render(press, eye) }
        end()
      }
      pitCount = 0
    },
    /** Oldest first. */
    save() {
      const out = new Uint16Array(logged * FIELDS), from = (head - logged + KEEP) % KEEP
      const tail = Math.min(logged, KEEP - from)
      out.set(log.subarray(from * FIELDS, (from + tail) * FIELDS))
      out.set(log.subarray(0, (logged - tail) * FIELDS), tail * FIELDS)
      return out
    },
    load(data: Uint16Array) {
      const n = Math.min(KEEP, Math.floor(data.length / FIELDS)), m = ATLAS / 65535
      log.set(data.subarray(0, n * FIELDS)); logged = n; head = n % KEEP
      if (fresh) this.step(0)
      for (let i = 0; i < n; i++) {
        const q = i * FIELDS
        put(log[q] * m, log[q + 1] * m, log[q + 2] * m, log[q + 3] * m, log[q + 4] / (log[q + 7] >= 16384 ? 1e4 : 1e6), log[q + 5] / 65535, log[q + 6] / 65535, log[q + 7] / 8192)
      }
      flush()
    },
    forget() { logged = head = 0; fresh = true },
  }
}

/** Where somebody sat down, leaned over, or put a hand to get up again. The last one lies on top. */
const CRUSH = (() => {
  const r = random('a nap after lunch')
  return Array.from({ length: 52 }, (_, i) => {
    const a = r() * Math.PI
    return { sheet: ['far cushion', 'near cushion', 'far cushion', 'far arm'][i % 4], u: r(), v: r(), c: Math.cos(a), s: Math.sin(a), long: 0.075 + r() * 0.1, wide: 0.05 + r() * 0.045, turn: (r() - 0.5) * 3, lean: 0.03 + r() * 0.27, seed: r() * 40 }
  })
})()

/** How the cloth lay when you came in: brushed one way, but sat on, slept on, and patted by a child. */
function rest(s: Sheet, u: number, v: number): [number, number] {
  let [x, y] = s.nap
  const l = Math.hypot(x, y); x /= l; y /= l
  // broad bands where a brush or a skirt went over it, and swirls where somebody shifted their weight
  const cushion = s.name.endsWith('cushion')
  const turn = noise2(u * 2.9 + v * 1.3 + s.u * 9, v * 3.3 - u * 1.2 + s.v * 7) * 0.75 + noise2(u * 7 - v * 5 + 5, v * 7 + u * 5 + s.v) * 0.3
  const swing = (a: number, k: number): [number, number] => [(x * Math.cos(a) - y * Math.sin(a)) * k, (x * Math.sin(a) + y * Math.cos(a)) * k]
  // Sat upright again by years of use: a middle tone, so that a stroke either way has somewhere to go.
  let [rx, ry] = swing(turn, cushion ? 0.13 + noise2(u * 4.4 + 31, v * 5.2) * 0.07 : 0.36 + noise2(u * 4.4 + 31, v * 5.2) * 0.13)
  if (s.name !== 'back') {
    for (const k of CRUSH) {
      if (k.sheet !== s.name) continue
      const dx = u - k.u * s.w, dy = v - k.v * s.h
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 1.25 * Math.max(k.long, k.wide)) continue
      const d = Math.hypot((dx * k.c + dy * k.s) / k.long, (dy * k.c - dx * k.s) / k.wide) + noise2(u * 9 + v * 5 + k.seed, v * 9 - u * 5) * 0.16 + noise2(u * 17 - v * 13, v * 17 + u * 13 + k.seed) * 0.07
      if (d > 1.02) continue
      const w = 1 - smooth(d, cushion ? 0.2 : 0.5, 1.02), [cx, cy] = swing(k.turn, cushion ? k.lean : k.lean * 1.9)
      rx += (cx - rx) * w; ry += (cy - ry) * w
    }
  }
  const m = Math.hypot(rx, ry), most = Math.min(1, 0.75 / (m + 1e-4))
  return [rx * most, ry * most]
}

function quadGeometry() {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
  g.setIndex([0, 2, 1, 1, 2, 3])
  g.instanceCount = 1
  return g
}
function quad(m: THREE.Material) {
  m.side = THREE.DoubleSide
  const mesh = new THREE.Mesh(quadGeometry(), m)
  mesh.frustumCulled = false
  return mesh
}
