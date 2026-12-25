import * as THREE from 'three/webgpu'
import {
  Break, Discard, Fn, If, Loop, abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, floor, ivec2, length,
  max, min, mix, mrt, normalize, positionLocal, sin, positionWorld, modelWorldMatrix, saturate, sign, smoothstep, step, texture, textureLoad, uniform,
  vec2, vec3, vec4, velocity,
} from 'three/tsl'
import { DX, N, SIZE, TILE, TILES, toHalf, type Slab } from './field.ts'

/** Coarse cells for skipping empty space: the highest and the mean level in each 16 x 16 block. */
const C = 16
const M = N / C
const CELL = C * DX
const TOP = 14
const LOW = -34
const HALF = SIZE / 2000

/** The GPU's copy of a slab. Only what a tool touched is sent. */
export class Skin {
  height: THREE.DataTexture
  state: THREE.DataTexture
  coarse: THREE.DataTexture
  private half = new Uint16Array(1)
  private bytes = new Uint8Array(1)
  private raw: { device: any; get(t: THREE.Texture): any } | null = null

  constructor(private renderer: THREE.WebGPURenderer) {
    const make = (data: any, w: number, format: any, type: any, filter: any) => {
      const t = new THREE.DataTexture(data, w, w, format, type)
      t.minFilter = t.magFilter = filter
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
      t.needsUpdate = true
      return t
    }
    this.height = make(new Uint16Array(N * N), N, THREE.RedFormat, THREE.HalfFloatType, THREE.LinearFilter)
    this.state = make(new Uint8Array(N * N * 4), N, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter)
    this.coarse = make(new Uint16Array(M * M * 4), M, THREE.RGBAFormat, THREE.HalfFloatType, THREE.LinearFilter)
    const backend = renderer.backend as any
    if (backend.isWebGPUBackend) {
      for (const t of [this.height, this.state, this.coarse]) renderer.initTexture(t)
      this.raw = { device: backend.device, get: (t) => backend.get(t).texture }
    }
  }

  /** Sends what changed, in rows of tiles, up to `most` tiles a call so that a whole new slab never costs a frame. */
  send(slab: Slab, most = 700) {
    if (!slab.waiting) return
    const { stale } = slab
    for (let k = 0; k < TILES * TILES && most > 0; k++, this.at = (this.at + 1) % (TILES * TILES)) {
      const t = this.at
      if (!stale[t]) continue
      const ty = Math.floor(t / TILES), tx = t % TILES
      let n = 0
      while (tx + n < TILES && stale[t + n]) { stale[t + n] = 0; n++ }
      slab.waiting -= n
      most -= n
      const x0 = tx * TILE, y0 = ty * TILE, w = n * TILE
      if (this.half.length < w * TILE) { this.half = new Uint16Array(N * TILE); this.bytes = new Uint8Array(N * TILE * 4) }
      slab.compose(x0, y0, x0 + w - 1, y0 + TILE - 1, this.half, this.bytes)
      this.put(x0, y0, w, TILE, this.half, this.bytes, false)
      if (!slab.waiting) break
    }
    this.sendCoarse()
  }
  private at = 0

  private sendCoarse() {
    if (this.raw) this.raw.device.queue.writeTexture({ texture: this.raw.get(this.coarse) }, this.coarse.image.data as any, { bytesPerRow: M * 8, rowsPerImage: M }, [M, M])
    else this.coarse.needsUpdate = true
  }

  /** Upload finished pixels; also used for slabs that a worker has already composed. */
  put(x0: number, y0: number, w: number, h: number, half: Uint16Array, bytes: Uint8Array, whole = true) {
    const mips = this.coarse.image.data as unknown as Uint16Array
    for (let cy = 0; cy < h; cy += C) for (let cx = 0; cx < w; cx += C) {
      let top = -99, sum = 0
      for (let y = 0; y < C; y++) for (let k = (cy + y) * w + cx, e = k + C; k < e; k++) {
        const v = fromHalf(half[k])
        if (v > top) top = v
        sum += v
      }
      const o = (((y0 + cy) / C) * M + (x0 + cx) / C) * 4
      mips[o] = toHalf(top + 0.06)
      mips[o + 1] = toHalf(sum / (C * C))
    }
    if (this.raw) {
      const { queue } = this.raw.device
      const at = { x: x0, y: y0 }
      queue.writeTexture({ texture: this.raw.get(this.height), origin: at }, half as any, { bytesPerRow: w * 2, rowsPerImage: h }, [w, h])
      queue.writeTexture({ texture: this.raw.get(this.state), origin: at }, bytes as any, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h])
      if (whole) this.sendCoarse()
      return
    }
    const H = this.height.image.data as any, S = this.state.image.data as any
    for (let y = 0; y < h; y++) {
      H.set(half.subarray(y * w, (y + 1) * w), (y0 + y) * N + x0)
      S.set(bytes.subarray(y * w * 4, (y + 1) * w * 4), ((y0 + y) * N + x0) * 4)
    }
    this.height.needsUpdate = this.state.needsUpdate = this.coarse.needsUpdate = true
  }
}

function fromHalf(h: number): number {
  const e = (h >> 10) & 31
  const v = e ? POW[e] * (1024 + (h & 1023)) : 0
  return h & 0x8000 ? -v : v
}
const POW = Float64Array.from({ length: 32 }, (_, e) => 2 ** (e - 25))

/** Sand: 12.8 cm of it, tiling. Slopes in rg, pale and dark grains in b, pits in a. */
export function sand(): THREE.DataTexture {
  const n = 512
  const h = new Float32Array(n * n), tone = new Float32Array(n * n).fill(0.5)
  let s = 77
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  for (let k = 0; k < 26000; k++) {
    const x = rnd() * n, y = rnd() * n, r = 0.8 + rnd() * rnd() * 3.4, up = (rnd() < 0.72 ? 1 : -1) * r * (0.35 + rnd() * 0.4), t = rnd()
    const e = Math.ceil(r)
    for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) {
      const q = (i * i + j * j) / (r * r)
      if (q >= 1) continue
      const at = (((Math.floor(y) + j + n) % n) * n) + ((Math.floor(x) + i + n) % n)
      h[at] = h[at] * 0.5 + up * Math.sqrt(1 - q)
      tone[at] = tone[at] * 0.4 + t * 0.6
    }
  }
  const out = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x, gx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], gy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]
    out[k * 4] = 128 + Math.max(-127, Math.min(127, gx * 24)); out[k * 4 + 1] = 128 + Math.max(-127, Math.min(127, gy * 24))
    out[k * 4 + 2] = tone[k] * 255; out[k * 4 + 3] = 255 * Math.max(0, Math.min(1, 0.75 + h[k] * 0.18))
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** Tiling clouds at four sizes: damp maps, stains, moss, dust. */
export function clouds(): THREE.DataTexture {
  const n = 512, out = new Uint8Array(n * n * 4)
  let s = 991
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  ;[4, 11, 27, 64].forEach((cells, ch) => {
    const f = new Float32Array(n * n)
    let lo = 9, hi = -9
    for (let o = 0, c = cells, a = 1; o < 5 && c < n / 2; o++, c *= 2, a *= 0.52) {
      const g = Float32Array.from({ length: c * c }, rnd)
      for (let y = 0; y < n; y++) {
        const fy = (y / n) * c, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y1 = (iy + 1) % c
        for (let x = 0; x < n; x++) {
          const fx = (x / n) * c, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x1 = (ix + 1) % c
          const p = g[iy * c + ix] * (1 - sx) + g[iy * c + x1] * sx, q = g[y1 * c + ix] * (1 - sx) + g[y1 * c + x1] * sx
          f[y * n + x] += (p + (q - p) * sy) * a
        }
      }
    }
    for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v }
    for (let i = 0; i < f.length; i++) out[i * 4 + ch] = (255 * (f[i] - lo)) / (hi - lo)
  })
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

export interface Weather {
  /** How dark with water the whole slab is, 1 soup .. 0 dry. */
  damp: any
  /** Standing bleed water: the mirror in the low places. */
  film: any
  /** Rain and feet, 0 new .. 1 a season or more. */
  age: any
  seed: any
  /** Toward the light, world space, and how far each point must lean toward a near lamp instead. */
  light: any
  lamp: any
  near: any
  /** A press the paste has not yet given in to: x mm, y mm, depth mm, radius mm. Less than nothing is the wave the stick pushes ahead of it. */
  dimple: any
  /** A shiver after a knock: x, y, radius of the wave front, height. */
  shiver: any
  /** The tool stirring the water round it: x, y, how much, and where the ripples have got to. */
  stir: any
  /** Light of the open sky, for what stands in water, and the leaves that hang in front of it. */
  sky: any
  leaves: THREE.Texture | null
  /** Millimetres under the floated level at which bleed water stands. */
  water: any
  pixel: any
}
export function weather(): Weather {
  return {
    damp: uniform(0.6), film: uniform(0.3), age: uniform(0), seed: uniform(0), light: uniform(new THREE.Vector3(0.4, 0.5, -0.8)), lamp: uniform(new THREE.Vector3(1, 4, -5)), near: uniform(0),
    dimple: uniform(new THREE.Vector4(0, 0, 0, 10)), shiver: uniform(new THREE.Vector4(0, 0, 0, 0)), pixel: uniform(0.0008),
    stir: uniform(new THREE.Vector4(0, 0, 0, 0)), sky: uniform(new THREE.Color(0, 0, 0)), leaves: null, water: uniform(30),
  }
}

export interface Bare {
  /** mm across the slab, and which slab, so that no two are stained alike. */
  q: any; seed: any; slope: any; torn: any; pool: any; stone: any; shade: any; z: any; mean: any; world: any
  /** Share of the sky this point can see, and whether its mirror image of the sky is clear of the lips. */
  open: any; mirror: any
  /** 1 where the cut is new and the water has not come back yet. From the eye to the point, world space. */
  fresh?: any; eye?: any
}

/** Concrete from the hour it is poured to the year it is worn: one description for the wet slab and for every old one. */
export function dress(m: THREE.MeshPhysicalNodeMaterial, w: Pick<Weather, 'damp' | 'film' | 'age'> & Partial<Weather>, b: Bare, grit: THREE.Texture, stain: THREE.Texture) {
  const { q, slope, torn, pool, stone, shade } = b
  const g1 = texture(grit, q.div(128)), g2 = texture(grit, vec2(q.y, q.x.negate()).div(71.3).add(0.37))
  // The same sand again, four times as big: what is still seen from a metre up.
  const g3 = texture(grit, vec2(q.y, q.x).div(470).add(0.61))
  const off = vec2(b.seed.mul(0.371), b.seed.mul(0.618)).fract()
  const n1 = texture(stain, q.div(2600).add(off)).toVar(), n2 = texture(stain, q.div(620).add(off.yx)).toVar()
  const blot = n1.r.mul(0.6).add(n1.b.mul(0.28)).add(n2.g.mul(0.12)).toVar(), fineN = n2.a.mul(0.5).add(n1.b.mul(0.5))
  const lower = saturate(b.mean.sub(b.z).mul(0.22).add(0.35))

  // ----- wet
  // Bleed water stands level, so its shore is wherever the paste dips under it. A new cut is dry until it wells back.
  // Water pulls itself smooth at the rim, so its map is a blurred one.
  const calm = (texture(stain, q.div(2600).add(off)) as any).bias(3.2).toVar(), sheet = calm.r.mul(0.62).add(calm.b.mul(0.38))
  const wide = smoothstep(float(0.97).sub(w.film.mul(0.62)), float(1.06).sub(w.film.mul(0.6)), sheet.mul(1.05).add(lower.mul(0.025)))
  const under = w.water ? w.water.negate().sub(b.fresh.mul(7)).sub(b.z) : float(-9)
  const pond = smoothstep(-0.12, 0.3, under).toVar('slabPond') as any
  // A cut frightens it off: the film draws back from the groove, stands up in a thin bright shore, and creeps in again.
  const back = b.fresh ? smoothstep(0.1, 0.34, b.fresh).mul(pond.oneMinus()).toVar('slabBack') as any : float(0)
  const shore = b.fresh ? smoothstep(0.04, 0.15, b.fresh).mul(smoothstep(0.36, 0.2, b.fresh)) : float(0)
  const film = saturate(pond.add(wide.mul(torn.mul(-0.7).add(1)).mul(smoothstep(0, 0.25, w.film)).mul(0.85))).mul(back.oneMinus()).toVar('slabFilm') as any
  // It dries from the thin places first, in maps. The skin goes before the inside, so a fresh cut is the darkest thing on it.
  const wet = saturate(w.damp.mul(1.35).sub(blot.sub(0.5).mul(0.55)).add(0.03).mul(smoothstep(0, 0.12, w.damp)).add(pool.mul(0.55).add(torn.mul(0.42)).mul(smoothstep(0, 0.4, w.damp)))).toVar('slabWet') as any

  // ----- old
  const a = w.age
  const edge = q.x.min(q.y).min(float(SIZE).sub(q.x)).min(float(SIZE).sub(q.y))
  const low = saturate(b.z.negate().sub(0.7).mul(0.32))
  const damp = saturate(low.mul(1.15).add(smoothstep(34, 4, edge.add(fineN.mul(26))).mul(0.75)))
  const moss = smoothstep(float(1.06).sub(a.mul(0.62)), float(1.22).sub(a.mul(0.5)), damp.mul(0.72).add(n2.b.mul(0.42)).add(n2.a.mul(0.2))).mul(smoothstep(0.08, 0.4, a)).toVar('slabMoss') as any
  const grime = smoothstep(0.36, 0.78, n1.g.mul(0.55).add(n2.r.mul(0.45)).add(low.mul(0.5)).add(smoothstep(90, 6, edge.add(fineN.mul(50))).mul(0.3))).mul(smoothstep(0, 0.45, a))
  // Lichen comes in pale coins, slowly.
  const lichen = smoothstep(0.7, 0.735, n2.b.mul(0.62).add(n2.a.mul(0.38))).mul(smoothstep(0.3, 0.75, a)).mul(smoothstep(0.35, 0.6, n1.r))
  // A line of feet down the middle keeps it pale and polished.
  const trod = exp(q.x.sub(SIZE * 0.5).div(330).pow(2).negate()).mul(a)
  // Hairline cracks follow where two clouds are equal.
  const path = abs(n1.b.sub(0.5).add(n2.b.sub(0.5).mul(0.14)))
  const cracked = b.seed.mul(0.7548).fract().greaterThan(0.62).select(float(1), float(0)).mul(smoothstep(0.12, 0.3, a))
  const crack = smoothstep(0.0036, 0.0009, path).mul(smoothstep(0.42, 0.5, n1.g)).mul(cracked).toVar('slabCrack') as any
  const gum = smoothstep(0.93, 0.95, texture(stain, q.div(1900).add(off.mul(3)).add(0.2)).a).mul(smoothstep(0.1, 0.5, a)).mul(low.oneMinus())

  const rough = mix(0.34, 1.15, torn).add(a.mul(0.5)).sub(trod.mul(0.25))
  const grain = g1.rg.sub(0.5).add(g2.rg.sub(0.5)).mul(rough).add(g3.rg.sub(0.5).mul(0.55)).mul(film.sub(pond.mul(0.6)).max(0).mul(-0.93).add(1)).mul(stone.mul(-0.75).add(1)).mul(0.62)
    .add(n2.ba.sub(texture(stain, q.div(620).add(off.yx).add(0.004)).ba).mul(moss).mul(5))
  // Air comes up where the stick has been, in beads that sit a while and go one by one.
  let micro: any = grain, bead: any = float(0), rim: any = float(0), dome: any = vec2(0)
  if (b.fresh) {
    const at = q.div(2.7), id = floor(at) as any, dice = (k: number) => (dot(id, vec2(12.9898 + k, 78.233 - k * 3.1)) as any).sin().mul(43758.5453).fract()
    const size = dice(1), age = dice(2), away = at.sub(id).sub(0.5).sub(vec2(dice(3), dice(4)).sub(0.5).mul(0.5)).div(size.mul(size).mul(0.2).add(0.08)).toVar() as any
    const r2 = dot(away, away) as any, lives = (step as any)(age.mul(0.8).add(0.16), b.fresh).mul(step(dice(5), pool.mul(0.9).add(0.05))).mul(smoothstep(0.3, 0.6, w.damp)).mul(stone.oneMinus())
    bead = smoothstep(1, 0.8, r2).mul(lives).toVar('slabBead')
    rim = (smoothstep(0.45, 0.95, r2) as any).mul(bead)
    dome = away.mul(1.5)
    micro = (mix as any)(grain, dome, bead)
  }
  const nWorld = normalize(vec3(slope.x.add(micro.x).negate(), 1, slope.y.add(micro.y).negate()))
  m.normalNode = normalize(cameraViewMatrix.transformDirection(nWorld))

  const tone = g1.b.sub(0.5).mul(0.5).add(g2.b.sub(0.5).mul(0.4)).add(g3.b.sub(0.5).mul(0.62))
  const warm = b.seed.mul(0.5497).fract()
  const dry = mix(vec3(0.35, 0.338, 0.312), vec3(0.3, 0.298, 0.29), warm), soaked = vec3(0.066, 0.069, 0.07)
  let paste: any = mix(dry, soaked, smoothstep(0, 1, wet)).mul(tone.mul(mix(0.5, 0.75, torn).add(a.mul(0.5))).add(1)).mul(clamp(b.z.sub(b.mean).mul(0.22), -0.16, 0.16).mul(torn.oneMinus()).add(1)).mul(blot.sub(0.5).mul(0.34).add(1))
  paste = mix(paste, paste.mul(vec3(0.5, 0.47, 0.41)), grime.mul(0.85))
  paste = mix(paste, vec3(0.42, 0.43, 0.36), lichen.mul(0.55))
  paste = paste.mul(trod.mul(0.1).add(1)).mul(mix(1, 0.8, a))
  paste = mix(paste, vec3(0.035, 0.033, 0.032), max(crack.mul(0.9), gum.mul(0.7)))
  const rock = mix(mix(vec3(0.22, 0.21, 0.2), vec3(0.36, 0.27, 0.18), smoothstep(0.2, 0.6, shade)), vec3(0.5, 0.46, 0.4), smoothstep(0.72, 0.95, shade)).mul(mix(1, 0.55, wet)).mul(tone.mul(0.5).add(1))
  // Through standing water everything is a shade deeper, more so where it is deep.
  const drowned = mix(float(1), exp(under.max(0).mul(-0.1)).mul(0.8), pond)
  // Bleed water is not clear: it carries cement, and goes grey-green with depth.
  const cloudy = exp(under.max(0).mul(-0.2)).oneMinus().mul(pond).mul(0.6)
  const green = mix(vec3(0.045, 0.062, 0.016), vec3(0.13, 0.15, 0.035), n2.a.mul(0.7).add(g1.b.mul(0.3)))
  // Under the lamp only what faces it is lit: the bottom of a cut must be as black as it is, or letters lie there like blue rope.
  const night = w.near ?? float(0)
  const cavity = b.open.mul(mix(float(1), b.open.mul(b.open), film.oneMinus().mul(night))).mul(mix(1, g1.a.mul(g2.a).mul(1.15), torn.mul(0.4).add(0.5)))
  m.colorNode = mix(mix(mix(paste, mix(paste, rock, 0.72), stone), green, moss).mul(drowned).mul(rim.mul(-0.55).add(bead.mul(0.3)).add(1)).mul(shore.mul(w.film).mul(-0.3).add(1)).mul(film.mul(pond.oneMinus()).mul(-0.3).add(1)), vec3(0.08, 0.087, 0.08), cloudy)
  m.aoNode = cavity.mul(crack.mul(-0.5).add(1))
  m.roughnessNode = clamp(mix(mix(0.93, 0.55, wet), 0.4, film).add(stone.mul(-0.12)).sub(trod.mul(0.16)).add(moss.mul(0.2)), 0.12, 1)
  m.metalnessNode = float(0)
  // The low sun in a wet street would wash the letters out, so half of its glare is taken off. The lamp keeps all of it.
  m.specularIntensityNode = mix(0.45, 0.8, wet).mul(mix(mix(float(1), float(0.45), wet), float(1), night))
  // Floated cream has a satin skin while it is wet. Water has a real one, flat but for what the tool stirs up.
  const skin = wet.mul(0.3).mul(torn.mul(-0.7).add(1)).mul(stone.mul(-0.5).add(1))
  // By day its shine is drawn below, with the leaves in it; the plain sky of the surroundings would lie on it like chalk.
  m.clearcoatNode = max(max(film.mul(mix(float(0.42), float(1), night)), skin.mul(back.oneMinus())).mul(mix(mix(float(1), float(0.5), wet), float(1), night)), bead).mul(b.mirror.mul(0.9).add(0.1))
  m.clearcoatRoughnessNode = mix(0.36, 0.06, max(film, bead))
  let coat: any = vec2(slope.x, slope.y).add(grain.mul(0.3)).mul(pond.oneMinus())
  if (w.stir && w.sky && b.eye) {
    const from = q.sub(w.stir.xy), far = length(from).add(0.01)
    coat = coat.add(from.div(far).mul(sin(far.mul(0.75).sub(w.stir.w)).mul(exp(far.mul(-0.045))).mul(w.stir.z)).mul(film))
    coat = mix(coat, dome, bead).toVar('slabCoat')
    // What the water shows of the crown overhead: it slides as the head moves, which is how you know it is water.
    const n = normalize(vec3(coat.x.negate(), 1, coat.y.negate())), v = b.eye, r = v.sub(n.mul(dot(v, n).mul(2)))
    const at = b.world.xz.add(r.xz.div(r.y.max(0.15)).mul(3.6))
    // Sharp in water, blurred in the satin of floated cream.
    const satin = wet.mul(0.42).mul(torn.mul(-0.8).add(1)).mul(stone.mul(-0.6).add(1)).mul(back.oneMinus()), dull = film.oneMinus().mul(3.4)
    const gaps = w.leaves ? texture(w.leaves, at.div(2.3)).bias(dull).g.mul(texture(w.leaves, at.div(6.1).add(0.31)).b.mul(0.75).add(0.25)) : float(1)
    const edge = float(1).sub(dot(v.negate(), n).max(0)).pow(3.2).mul(1.25).add(0.05)
    m.emissiveNode = (w.sky as any).mul(gaps.mul(gaps).mul(1.7).add(0.08)).mul(edge).mul(max(max(film, satin), bead.mul(1.6)).add(shore.mul(w.film).mul(1.1)).add(film.mul(film.oneMinus()).mul(1.6))).mul(b.mirror)
  }
  m.clearcoatNormalNode = normalize(cameraViewMatrix.transformDirection(normalize(vec3(coat.x.negate(), 1, coat.y.negate()))))
}

/**
 * The slab is a flat lid that looks down into the height field: each pixel walks its ray to the real surface, then walks
 * again toward the light, so a lip hides what is behind it and throws its own shadow. It writes true depth, so a stick
 * standing in a groove is really in it.
 */
export function slabMesh(skin: Skin, weather: Weather, grit: THREE.Texture, stain: THREE.Texture) {
  // Three slabs can be seen this close. They share one shader, and each brings its own pictures and weather to it.
  const m = new THREE.MeshPhysicalNodeMaterial()
  m.name = 'slab'
  m.userData.of = { skin, weather }
  if (!shared) write(shared = m, grit, stain)
  else for (const k of Object.keys(shared)) if (/Node$/.test(k)) (m as any)[k] = (shared as any)[k]
  const mesh = new THREE.Mesh(LID, m)
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.frustumCulled = false
  return mesh
}
const LID = new THREE.PlaneGeometry(HALF * 2 + 0.18, HALF * 2 + 0.18).rotateX(-Math.PI / 2).translate(0, TOP / 1000, 0)
let shared: THREE.MeshPhysicalNodeMaterial | null = null
type Of = { skin: Skin; weather: Weather }

function write(m: THREE.MeshPhysicalNodeMaterial, grit: THREE.Texture, stain: THREE.Texture) {
  const mine = m.userData.of as Of
  const own = (k: 'height' | 'state' | 'coarse') => { const t = texture(mine.skin[k]) as any; t.onObjectUpdate(({ material }: any) => { t.value = (material.userData.of as Of).skin[k] }); return t }
  const w = { leaves: mine.weather.leaves } as Weather
  for (const [k, u] of Object.entries(mine.weather)) if (k !== 'leaves') (w as any)[k] = (uniform as any)(u.value).onObjectUpdate(({ material }: any) => (material.userData.of as Of).weather[k as 'damp'].value)
  const hTex = own('height'), sTex = own('state'), cTex = own('coarse')
  const uvOf = (q: any) => q.div(SIZE)

  const level = Fn(([q]: any) => {
    const z = (hTex as any).sample(uvOf(q)).level(0).r.toVar()
    const d = q.sub(w.dimple.xy).toVar(), r2 = dot(d, d).div(w.dimple.w.mul(w.dimple.w))
    z.subAssign(w.dimple.z.mul(exp(r2.negate())))
    const wave = length(q.sub(w.shiver.xy)).sub(w.shiver.z).div(9)
    z.addAssign(w.shiver.w.mul(exp(wave.mul(wave).negate())).mul(wave.mul(2)))
    return z
  }).setLayout({ name: 'slabLevel', type: 'float', inputs: [{ name: 'q', type: 'vec2' }] }) as any

  const cellAt = (q: any) => (textureLoad as any)(cTex, (ivec2 as any)(clamp(floor(q.div(CELL)), 0, M - 1)), 0)

  /** Where the eye's ray meets the concrete, in slab mm (x, y, up). w is 0 when it leaves by a side. */
  const look = Fn(([from, dir]: any) => {
    const down = max(dir.y.negate(), 0.04)
    const D = vec2(dir.x, dir.z).div(down).toVar()
    const o = from.xy.toVar()
    const inv = vec2(1).div(vec2(sign(D.x).mul(max(abs(D.x), 1e-5)), sign(D.y).mul(max(abs(D.y), 1e-5)))).toVar()
    const a = o.negate().mul(inv).toVar(), b = vec2(SIZE).sub(o).mul(inv).toVar()
    const t = max(max(min(a.x, b.x), min(a.y, b.y)), 0).add(1e-3).toVar()
    const leave = min(max(a.x, b.x), max(a.y, b.y)).toVar()
    const fine = min(float(0.75).div(max(length(D), 0.2)), 1.4).toVar()
    const before = t.toVar()
    const ok = float(0).toVar()
    Loop(72, () => {
      const h = from.z.sub(t).toVar()
      If(t.greaterThan(leave).or(h.lessThan(LOW)), () => { Break() })
      const q = o.add(D.mul(t)).toVar()
      const roof = cellAt(q).r.add(0.4).sub(w.dimple.z.min(0)).toVar()
      If(h.greaterThan(roof), () => {
        const edge = floor(q.div(CELL)).add(step(vec2(0), D)).mul(CELL)
        const out = edge.sub(q).mul(inv)
        before.assign(t)
        t.addAssign(min(min(out.x, out.y).add(0.01), h.sub(roof).add(0.01)))
      }).Else(() => {
        If(h.lessThanEqual(level(q)), () => { ok.assign(1); Break() })
        before.assign(t)
        t.addAssign(fine)
      })
    })
    Loop(4, () => {
      const mid = before.add(t).mul(0.5).toVar()
      If(from.z.sub(mid).lessThanEqual(level(o.add(D.mul(mid)))), () => { t.assign(mid) }).Else(() => { before.assign(mid) })
    })
    return vec4(o.add(D.mul(t)), from.z.sub(t), ok)
  }).setLayout({ name: 'slabLook', type: 'vec4', inputs: [{ name: 'eye0', type: 'vec3' }, { name: 'dir', type: 'vec3' }] }) as any

  /** How much of the sun's disc clears every lip on the way to it. */
  const reach = Fn(([p, L]: any) => {
    const flat = max(length(L.xz), 0.02).toVar()
    const D = L.xz.div(flat).toVar(), rise = L.y.div(flat).toVar()
    const inv = vec2(1).div(vec2(sign(D.x).mul(max(abs(D.x), 1e-4)), sign(D.y).mul(max(abs(D.y), 1e-4)))).toVar()
    const open = float(1).toVar(), t = float(0.7).toVar()
    Loop(44, () => {
      const q = p.xy.add(D.mul(t)).toVar(), h = p.z.add(rise.mul(t)).toVar()
      If(h.greaterThan(TOP).or(open.lessThan(0.02)).or(q.x.lessThan(0)).or(q.y.lessThan(0)).or(q.x.greaterThan(SIZE)).or(q.y.greaterThan(SIZE)), () => { Break() })
      const roof = cellAt(q).r
      If(h.greaterThan(roof.add(t.mul(0.03))), () => {
        const edge = floor(q.div(CELL)).add(step(vec2(0), D)).mul(CELL)
        const out = edge.sub(q).mul(inv)
        t.addAssign(max(min(out.x, out.y), 0.02).add(0.05))
      }).Else(() => {
        const gap = h.sub(level(q)).div(t)
        open.assign(min(open, gap.mul(26).add(0.6)))
        t.addAssign(max(t.mul(0.07), 0.55))
      })
    })
    return smoothstep(0, 1, saturate(open))
  }).setLayout({ name: 'slabReach', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'L', type: 'vec3' }] }) as any

  const eye = positionWorld.sub(cameraPosition)
  const start = vec3(positionLocal.x.add(HALF).mul(1000), positionLocal.z.add(HALF).mul(1000), positionLocal.y.mul(1000))
  const hit = Fn(() => {
    const r = look(start, normalize(eye)).toVar()
    If(r.w.lessThan(0.5), () => { Discard() })
    return r
  })().toVar('slabHit') as any
  const local = vec3(hit.x.div(1000).sub(HALF), hit.z.div(1000), hit.y.div(1000).sub(HALF))
  const world = modelWorldMatrix.mul(vec4(local, 1)).xyz.toVar('slabWorld') as any
  const view = cameraViewMatrix.mul(vec4(world, 1)).toVar('slabView') as any
  const clip = (cameraProjectionMatrix as any).mul(view)
  m.depthNode = clip.z.div(clip.w)
  m.receivedShadowPositionNode = world

  // The motion of the real surface, not of the lid above it, or the temporal pass would smear every lip.
  const v = velocity as any
  const nowClip = v.currentProjectionMatrix.mul(view)
  const wasView = v.previousCameraViewMatrix.mul(vec4(world, 1))
  const wasClip = v.previousProjectionMatrix.mul(wasView)
  m.mrtNode = mrt({ velocity: vec4(nowClip.xy.div(nowClip.w).sub(wasClip.xy.div(wasClip.w)), view.z.sub(wasView.z), 0) })

  const q = hit.xy
  const st = (sTex as any).sample(uvOf(q)).level(0).toVar('slabState') as any
  const torn = st.r, pool = st.g, stone = st.b, shade = st.a
  // Slopes over at least a texel and at least a pixel.
  const e = max(length(eye).mul(w.pixel).mul(1000).mul(0.6), DX).toVar('slabStep') as any
  const gx = level(q.add(vec2(e, 0))).sub(level(q.sub(vec2(e, 0)))).div(e.mul(2))
  const gy = level(q.add(vec2(0, e))).sub(level(q.sub(vec2(0, e)))).div(e.mul(2))
  const slope = vec2(gx, gy).toVar('slabSlope') as any

  const raw = (p: any) => (hTex as any).sample(uvOf(p)).level(0).r
  const open = Fn(() => {
    const shut = float(0).toVar()
    for (let i = 0; i < 6; i++) {
      const d = vec2(Math.cos(i * 1.0472 + 0.3), Math.sin(i * 1.0472 + 0.3))
      const s = max(max(raw(q.add(d.mul(3.5))).sub(hit.z).div(3.5), raw(q.add(d.mul(9))).sub(hit.z).div(9)), 0)
      shut.addAssign(s.div(s.mul(s).add(1).sqrt()))
    }
    return shut.div(6).oneMinus()
  })().toVar('slabOpen') as any
  const fresh = shade.mul(smoothstep(0.02, 0, stone))
  const mirror = Fn(() => {
    const v = normalize(eye), flat = v.xz.div(max(length(v.xz), 0.05))
    // Standing water is a level lid over the groove, so what it mirrors is judged from the lid and not from the bottom.
    const lid = max(hit.z, w.water.negate().sub(fresh.mul(7))).toVar(), on = q.sub(v.xz.div(v.y.negate().max(0.1)).mul(lid.sub(hit.z))).toVar()
    const s = max(raw(on.add(flat.mul(3))).sub(lid).div(3), raw(on.add(flat.mul(8))).sub(lid).div(8))
    return smoothstep(s.sub(0.12), s.add(0.2), v.y.negate().div(max(length(v.xz), 0.05)))
  })().toVar('slabMirror') as any

  const mean = (cTex as any).sample(uvOf(q)).level(0).g
  dress(m, w, { q, seed: w.seed, slope, torn, pool, stone, shade, z: hit.z, mean, world, open, mirror, fresh, eye: normalize(eye) }, grit, stain)
  const L = (normalize as any)(mix(w.light, w.lamp.sub(world), w.near))
  m.receivedShadowNode = Fn(([shadow]: any) => shadow.mul(reach(vec3(hit.xy, hit.z.add(0.12)), L))) as any
}

