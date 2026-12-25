import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { random } from '@core/feel'
import { TILE } from './plan'
import { PRINT, type Print } from './print.gen'

export const {
  abs, attribute, cameraPosition, clamp, color, cos, dot, float, floor, Fn, fract, fwidth, length, max, min, mix, mod, mx_noise_float, normalLocal, normalView,
  normalWorld, pmremTexture, positionLocal, positionView, positionViewDirection, positionWorld, pow, sin, smoothstep, sqrt, step, texture, transformNormalToView, uniform, uv, vec2, vec3, vec4,
  varying, vertexIndex, instanceIndex, normalize, cross, reflect, reflectVector, screenUV, exp, atan, sign, uniformArray, select,
} = TSL as Record<string, any>
export type N = any

/** One tileable sheet of noise, four different grains in its channels, shared by every material in the room. */
function noiseSheet(size = 512) {
  const r = random('party-noise')
  const data = new Uint8Array(size * size * 4)
  const layer = (freqs: number[], gains: number[]) => {
    const out = new Float32Array(size * size)
    freqs.forEach((f, k) => {
      const g = new Float32Array(f * f)
      for (let i = 0; i < g.length; i++) g[i] = r()
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x / size) * f, v = (y / size) * f
        const x0 = Math.floor(u), y0 = Math.floor(v)
        let a = u - x0, b = v - y0
        a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b)
        const at = (i: number, j: number) => g[(j % f) * f + (i % f)]
        out[y * size + x] += gains[k] * ((at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b)
      }
    })
    let lo = Infinity, hi = -Infinity
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    return out.map((v) => (v - lo) / (hi - lo))
  }
  const L = [layer([4, 8, 16, 32], [1, 0.5, 0.25, 0.12]), layer([16, 32, 64, 128], [1, 0.6, 0.4, 0.25]), layer([64, 128, 256], [1, 0.8, 0.6]), layer([256, 512], [1, 1])]
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(L[c][i] * 255)
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipMapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}
export const noiseMap = noiseSheet()
/** The broad channel again, for shapes that are coloured by hand. Units of the sheet. */
export const noiseAt = (x: number, y: number) => { const d = noiseMap.image.data as Uint8Array, n = noiseMap.image.width; return d[(((Math.floor(y * n) % n) + n) % n * n + ((Math.floor(x * n) % n) + n) % n) * 4 + 1] / 255 }
/** r broad clouds, g blotches, b grain, a speckle. `p` in metres, one sheet covers `size` metres. */
export const grain = (p: N, size = 1): N => texture(noiseMap, p.div(size))

export const hash2 = (p: N): N => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453))
export const hash1 = (p: N): N => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))

// ------------------------------------------------------------------ one material for nearly everything
/**
 * What a thing is made of, as numbers. They are written onto its corners, so paint, china, brass, plastic and paper are all
 * the same material to the graphics card: one program to compile, and things that never move can be fused into one mesh.
 */
export interface Coat {
  tint: string; rough: number
  metal?: number
  /** Roller texture, brush marks, a cast surface. */
  bump?: number
  /** 0 new .. 1 forty years in a bathroom: yellowing on paint, tarnish on metal. */
  age?: number
  /** 1 when the brush went up and down. */
  streak?: number
  /** Takes its colour from this square of the printed sheet instead. */
  print?: boolean
  /** Seen from behind too. */
  both?: boolean
  /** Its own colour at each corner. */
  each?(i: number, out: THREE.Color): void
}
export const isCoat = (x: unknown): x is Coat => typeof (x as Coat)?.tint === 'string'

export const paint = (o: { color: string; rough?: number; bump?: number; dirt?: number; streak?: boolean }): Coat => ({ tint: o.color, rough: o.rough ?? 0.6, bump: o.bump ?? 0.05, age: o.dirt ?? 0.35, streak: o.streak ? 1 : 0 })
export const china = (tint = '#e9e4d8', o: { stain?: number } = {}): Coat => ({ tint, rough: 0.12, age: o.stain ?? 0.25 })
export const metal = (tint: string, rough: number, o: { tarnish?: number } = {}): Coat => ({ tint, rough, metal: 1, age: o.tarnish ?? 0.3 })
export const plain = (tint: string, rough = 0.5, o: { metal?: number; both?: boolean } = {}): Coat => ({ tint, rough, metal: o.metal ?? 0, both: o.both })
export const printed = (rough = 0.4, both = false): Coat => ({ tint: '#ffffff', rough, print: true, both })

const blank = PRINT.blank, BLANK = [(blank[0] + 0.5) / 8, 1 - (blank[1] + 0.5) / 8] as const
const col = new THREE.Color()
/** Writes a coat onto a shape. */
export function dress(g: THREE.BufferGeometry, c: Coat): THREE.BufferGeometry {
  if (c.both) g = twice(g)
  const n = g.attributes.position.count, tint = new Float32Array(n * 4), how = new Float32Array(n * 4)
  col.set(c.tint)
  for (let i = 0; i < n; i++) {
    // the second half of a two-sided shape is the first half again
    if (c.each) c.each(c.both ? i % (n / 2) : i, col)
    tint[i * 4] = col.r; tint[i * 4 + 1] = col.g; tint[i * 4 + 2] = col.b; tint[i * 4 + 3] = c.rough
    how[i * 4] = c.metal ?? 0; how[i * 4 + 1] = c.bump ?? 0; how[i * 4 + 2] = c.age ?? 0; how[i * 4 + 3] = c.streak ?? 0
  }
  if (!c.print) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = BLANK[0]; uv[i * 2 + 1] = BLANK[1] } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)) }
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4)); g.setAttribute('how', new THREE.BufferAttribute(how, 4))
  return g
}
function twice(g: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry(), n = g.attributes.position.count
  for (const [k, a] of Object.entries(g.attributes)) { const s = a.itemSize, x = new Float32Array(n * s * 2); x.set(a.array as Float32Array); x.set(a.array as Float32Array, n * s); if (k === 'normal') for (let i = n * s; i < x.length; i++) x[i] = -x[i]; out.setAttribute(k, new THREE.BufferAttribute(x, s)) }
  const m = g.index?.count ?? n, idx = new Uint32Array(m * 2), at = (i: number) => (g.index ? g.index.getX(i) : i)
  for (let i = 0; i < m; i += 3) { idx[i] = at(i); idx[i + 1] = at(i + 1); idx[i + 2] = at(i + 2); idx[m + i] = at(i) + n; idx[m + i + 1] = at(i + 2) + n; idx[m + i + 2] = at(i + 1) + n }
  out.setIndex(new THREE.BufferAttribute(idx, 1))
  return out
}

/** The printed sheet: stickers, labels, posters. White where nothing is printed. */
export const sheet = new THREE.Texture(); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8
export const cut = (name: Print) => { const [x, y, w, h] = PRINT[name]; return { u0: x / 8, v0: 1 - (y + h) / 8, u1: (x + w) / 8, v1: 1 - y / 8 } }
export function mapTo(g: THREE.BufferGeometry, name: Print) {
  const c = cut(name), a = g.attributes.uv
  for (let i = 0; i < a.count; i++) a.setXY(i, c.u0 + (c.u1 - c.u0) * a.getX(i), c.v0 + (c.v1 - c.v0) * a.getY(i))
  return g
}

const tint: N = attribute('tint', 'vec4'), how: N = attribute('how', 'vec4')
/** One for the room, one for the party: the same thing under different lamps. */
function make(name: string) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = name
  const p: N = positionLocal, q: N = vec2(p.x.add(p.z.mul(0.73)), p.y.add(p.z.mul(0.37)))
  const metalAt: N = how.x, bump: N = how.y, age: N = how.z
  const big: N = grain(q, 1.7), mid: N = grain(q.add(0.31), 0.44), fine: N = grain(q.mul(mix(vec2(1), vec2(3.2, 0.3), how.w)), 0.13)
  const stain: N = smoothstep(0.48, 0.92, big.r).mul(age), tarnish: N = smoothstep(0.42, 0.8, mid.g.mul(0.55).add(big.g.mul(0.45))).mul(age).mul(metalAt)
  const face: N = tint.rgb.mul(texture(sheet, uv()).rgb).mul(mix(0.95, 1.04, mid.r))
  m.colorNode = mix(face.mul(mix(vec3(1), vec3(0.74, 0.58, 0.42), stain.mul(float(1).sub(metalAt)))), vec3(0.075, 0.052, 0.028), tarnish)
  m.metalnessNode = metalAt.mul(float(1).sub(tarnish.mul(0.35)))
  m.roughnessNode = tint.a.add(mid.g.sub(0.5).mul(age.add(bump).min(1).mul(0.2))).add(tarnish.mul(0.3)).clamp(0.05, 1)
  m.normalNode = transformNormalToView(normalize(normalLocal.add(vec3(fine.b.sub(0.5), fine.a.sub(0.5), fine.g.sub(0.5)).mul(bump)).add(vec3(mid.g.sub(0.5), mid.b.sub(0.5), mid.r.sub(0.5)).mul(bump.mul(0.6)))))
  return m
}
export const stuff = make('stuff'), stuffOut = make('stuff outside')
/** Chrome and brass are made of nothing but what they reflect, so they get all of it; everything else gets the room's fill. */
export function reflectIn(env: THREE.Texture) { for (const m of [stuff, stuffOut]) m.envNode = pmremTexture(env).mul(mix(1, 3, how.x)) }

// ------------------------------------------------------------------ tiles
export interface TileOptions {
  size: [number, number]
  grout?: number
  /** The glaze. A second colour makes a checkerboard. */
  color: string
  other?: string
  groutColor?: string
  rough?: number
  /** Radians that whoever laid them got each tile wrong by. */
  tilt?: number
  offset?: [number, number]
  vary?: number
  /** Extra darkness, wetness, reflections. Gets the metric uv and the tile mask. */
  finish?: (s: { p: N; tile: N; id: N; color: N; rough: N; normal: N }) => Partial<{ color: N; rough: N; normal: N; emissive: N }>
  dirt?: number
}
/** Glaze, row height, roughness, variation and tilt, written on the corners of a wall. */
export function glaze(g: THREE.BufferGeometry, color: string, o: { row: number; rough: number; vary: number; tilt: number }) {
  const n = g.attributes.position.count, a = new Float32Array(n * 4), b = new Float32Array(n * 4); col.set(color)
  for (let i = 0; i < n; i++) { a.set([col.r, col.g, col.b, o.rough], i * 4); b.set([o.row, o.vary, o.tilt, 0], i * 4) }
  g.setAttribute('tint', new THREE.BufferAttribute(a, 4)); g.setAttribute('how', new THREE.BufferAttribute(b, 4))
  return g
}

/**
 * Glazed tiles laid by a person. Works on any geometry whose uv is in metres and whose local z is the wall's normal.
 * Without a size and colour of its own it takes them from `glaze`.
 */
export function tiles(o: Partial<TileOptions>) {
  const m = new THREE.MeshStandardNodeMaterial(), own = !!o.size && !!o.color
  const p: N = uv().add(vec2(...(o.offset ?? [0, 0])))
  const size: N = own ? vec2(...o.size!) : vec2(TILE, how.x), vary: N = own ? float(o.vary ?? 0.06) : how.y, tilt: N = own ? float(o.tilt ?? 0.012) : how.z
  const cell: N = p.div(size)
  const id: N = floor(cell)
  const f: N = fract(cell).sub(0.5).mul(size)
  const h: N = hash2(id.add(17.3))
  const h2: N = hash2(id.add(91.7))
  const g = (o.grout ?? 0.003) / 2
  const d: N = size.mul(0.5).sub(abs(f)) // metres to the edge, both ways
  const edge: N = min(d.x, d.y)
  const aa: N = fwidth(p.x).add(fwidth(p.y)).mul(0.5).clamp(0.00005, 0.02)
  const tile: N = smoothstep(float(g).sub(aa), float(g).add(aa).add(0.0006), edge)
  const n: N = grain(p, 0.9), fine: N = grain(p.add(h.mul(3)), 0.21)
  // pillowed edge: the glaze runs thin and rolls over
  const roll = float(0.0045)
  const sx: N = smoothstep(roll.add(g), g, d.x).mul(sign(f.x)), sy: N = smoothstep(roll.add(g), g, d.y).mul(sign(f.y))
  const far: N = smoothstep(0.006, 0.0008, aa)
  const lean: N = h.sub(0.5).mul(tilt.mul(2))
  const cloud: N = grain(p.add(0.31), 0.35), wave: N = cloud.rg.sub(0.5).mul(0.026)
  const slope: N = vec2(sx, sy).mul(0.55).mul(far).mul(tile).add(lean.add(wave).mul(tile)).add(vec2(fine.b.sub(0.5), fine.a.sub(0.5)).mul(0.16).mul(float(1).sub(tile)))
  let normal: N = normalize(vec3(slope, 1))
  const base: N = own ? (o.other ? mix(color(o.color), color(o.other), mod(id.x.add(id.y), 2).abs()) : color(o.color)) : tint.rgb
  let glazed: N = base.mul(float(1).add(h2.x.sub(0.5).mul(vary.mul(2)))).mul(vec3(float(1).add(h2.y.sub(0.5).mul(vary)), 1, float(1).sub(h2.y.sub(0.5).mul(vary))))
  glazed = glazed.mul(mix(0.93, 1.03, n.r)).mul(mix(1, 0.86, smoothstep(0.006, g, edge).mul(0.7)))
  const dirt = o.dirt ?? 0.5
  const joint: N = color(o.groutColor ?? '#8d8474').mul(mix(0.35, 1.05, smoothstep(0.2, 0.75, n.g.mul(0.6).add(n.r.mul(0.4))))).mul(1 - dirt * 0.3)
  let c: N = mix(joint, glazed, tile)
  let rough: N = mix(float(0.86), (own ? float(o.rough ?? 0.16) : tint.a).add(n.g.sub(0.5).mul(0.12)).add(fine.r.sub(0.5).mul(0.05)), tile)
  if (o.finish) {
    const r = o.finish({ p, tile, id, color: c, rough, normal })
    c = r.color ?? c; rough = r.rough ?? rough; normal = r.normal ?? normal
    if (r.emissive) m.emissiveNode = r.emissive
  }
  m.colorNode = c
  m.roughnessNode = rough.clamp(0.04, 1)
  m.normalNode = transformNormalToView(normal)
  return m
}
