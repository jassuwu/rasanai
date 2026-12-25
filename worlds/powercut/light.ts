// Every mains source, the sky and the candle's bounce were path traced on their own, once. Light adds, so the
// whole evening is these few pictures of light turned up and down.
import * as THREE from 'three/webgpu'
import { attribute, clearcoatRoughness, float, getParallaxCorrectNormal, lights, normalWorld, pmremTexture, reflectVector, roughness, texture, uniform, uv, vec3 } from 'three/tsl'
import { ROOM as R } from './plan.ts'
import { file } from '@core/files'

/** A flame is not a point: right beside it, it is a small bright patch, and nothing it lights goes to infinity. */
export class Glow extends THREE.PointLight {}
class GlowNode extends (THREE.PointLightNode as any) {
  static get type() { return 'GlowNode' }
  setupDirect(builder: any) {
    const to: any = (this as any).getLightVector(builder), l: any = to.length()
    const end: any = l.div((this as any).cutoffDistanceNode).pow4().oneMinus().clamp().pow2()
    return { lightDirection: to.normalize(), lightColor: (this as any).colorNode.mul(end).div(l.mul(l).add(0.02)) }
  }
}
;(Glow as any).registerNode(GlowNode)

export const ATLAS = 512
export const PROBES = 14
export const MIRROR = 192

/** Colour times strength of each source. */
export const power = {
  /** Tube light and kitchen bulb; its colour is in the bake. */
  home: uniform(0),
  tv: uniform(new THREE.Color(0, 0, 0)),
  street: uniform(new THREE.Color(0, 0, 0)),
  sky: uniform(new THREE.Color(0, 0, 0)),
  /** Bounce of a flame on the table and of one out on the balcony. */
  inside: uniform(new THREE.Color(0, 0, 0)),
  outside: uniform(new THREE.Color(0, 0, 0)),
}

function plane() {
  const t = new THREE.DataTexture(new Float32Array(4 * 4), 2, 2, THREE.RGBAFormat, THREE.FloatType)
  t.minFilter = t.magFilter = THREE.NearestFilter
  t.needsUpdate = true
  return t
}
const mapA = texture(plane())
const mapB = texture(plane())

/** Two times four numbers, how much of each source reaches a place, and what that comes to right now. */
export const sources = (a: any, b: any) => a.rgb.mul(power.home)
  .add((power.tv as any).mul(a.a)).add((power.street as any).mul(b.r)).add((power.sky as any).mul(b.g))
  .add((power.inside as any).mul(b.b)).add((power.outside as any).mul(b.a))

/** What reaches the houses opposite. Our own tube is lost in the noise of the bake out there, and an eye still wide open would see that noise flash. */
const outdoors = (b: any) => (power.street as any).mul(b.r).add((power.sky as any).mul(b.g)).add((power.outside as any).mul(b.a))
export const onFronts: any = outdoors(attribute('aL1', 'vec4') as any)

const uv1 = uv(1)
export const onShell = sources(mapA.sample(uv1), mapB.sample(uv1))
export const onVertex: any = sources(attribute('aL0', 'vec4') as any, attribute('aL1', 'vec4') as any)

/** Six-sided ambient for things that move: hands, the candle, the fan. */
export function ambient() {
  const cube = Array.from({ length: 6 }, () => uniform(new THREE.Color(0, 0, 0)))
  const n = normalWorld
  const s = n.mul(n)
  const pick = (v: any, a: any, b: any) => v.greaterThan(0).select(a, b)
  const node = pick(n.x, cube[0], cube[1]).mul(s.x).add(pick(n.y, cube[2], cube[3]).mul(s.y)).add(pick(n.z, cube[4], cube[5]).mul(s.z))
  const c = new THREE.Color()
  return {
    node,
    /** Lights the cube from the baked probes around `p`. */
    at(p: THREE.Vector3) {
      for (let k = 0; k < 6; k++) cube[k].value.setRGB(0, 0, 0)
      let sum = 0
      for (let i = 0; i < PROBES; i++) sum += weigh(i, p)
      for (let i = 0; i < PROBES; i++) {
        const w = weigh(i, p) / sum
        if (w < 0.004) continue
        for (let k = 0; k < 6; k++) {
          const o = (i * 6 + k) * 8
          const d = probes
          const v = cube[k].value
          const h = power.home.value as number
          v.r += w * (d[o] * h); v.g += w * (d[o + 1] * h); v.b += w * (d[o + 2] * h)
          for (const [j, src] of rest) { c.copy(src.value as any).multiplyScalar(d[o + j] * w); v.add(c) }
        }
      }
    },
  }
}
const rest = [[3, power.tv], [4, power.street], [5, power.sky], [6, power.inside], [7, power.outside]] as const
const weigh = (i: number, p: THREE.Vector3) => 1 / (0.03 + probeAt(i).distanceToSquared(p)) ** 2

/** The probes sit along the walk from the sofa to the railing, in two heights. */
const spots = [[0.1, 1.6], [0.2, 0.36], [-0.5, -0.8], [0.7, -1.2], [0.8, -2.45], [0.75, -3.2], [1.4, -3.4]]
const at = Array.from({ length: PROBES }, (_, i) => new THREE.Vector3(spots[i % 7][0], i < 7 ? 0.72 : 1.5, spots[i % 7][1]))
export const probeAt = (i: number) => at[i]
export const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const
let probes = new Float32Array(PROBES * 6 * 8)

// ---------- what gets baked

export interface Fixed { mesh: THREE.Mesh; key: string; occlude: boolean; shell: boolean }
export const fixed: Fixed[] = []
const seen = new Map<string, number>()

/** Marks everything under `o` as standing still from now on. */
export function fix<T extends THREE.Object3D>(o: T, how: { occlude?: boolean; shell?: boolean } = {}): T {
  o.updateWorldMatrix(true, true)
  o.traverse((x) => {
    const mesh = x as THREE.Mesh
    if (!mesh.isMesh) return
    const name = o.name || mesh.name || 'thing'
    const n = seen.get(name) ?? 0
    seen.set(name, n + 1)
    if (!how.shell) {
      // Shares positions with its clones, owns its light.
      const g = new THREE.BufferGeometry()
      g.index = mesh.geometry.index
      for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, a as any)
      g.boundingBox = mesh.geometry.boundingBox; g.boundingSphere = mesh.geometry.boundingSphere
      for (const gr of mesh.geometry.groups) g.addGroup(gr.start, gr.count, gr.materialIndex)
      const count = g.attributes.position.count
      g.setAttribute('aL0', new THREE.Float16BufferAttribute(new Float16Array(count * 4), 4))
      g.setAttribute('aL1', new THREE.Float16BufferAttribute(new Float16Array(count * 4), 4))
      mesh.geometry = g
    }
    fixed.push({ mesh, key: name + '#' + n, occlude: how.occlude ?? true, shell: how.shell ?? false })
  })
  return o
}

/** Takes the pictures of light and hands every surface its share. */
export async function loadLight(url: string) {
  const r = await fetch(file(url)).catch(() => null)
  if (!r?.ok) { console.warn('[powercut] no baked light yet'); return false }
  const raw = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const head = new DataView(raw).getUint32(0, true)
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, head))) as { probes: number; mirror?: number; list: [string, number, number][] }
  const data = new Float16Array(raw, 4 + head)
  const texels = ATLAS * ATLAS
  lift(data, info, texels)
  for (const [node, from] of [[mapA, 0], [mapB, texels * 4]] as const) {
    const t = new THREE.DataTexture(data.slice(from, from + texels * 4) as any, ATLAS, ATLAS, THREE.RGBAFormat, THREE.HalfFloatType)
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.needsUpdate = true
    node.value = t
  }
  probes = Float32Array.from(data.subarray(info.probes, info.probes + PROBES * 48))
  if (info.mirror) reflect(data.subarray(info.mirror, info.mirror + MIRROR * MIRROR * 16))
  const where = new Map(info.list.map((e) => [e[0], e]))
  const lost: string[] = []
  for (const f of fixed) {
    if (f.shell) continue
    const e = where.get(f.key)
    const count = f.mesh.geometry.attributes.position.count
    if (!e || e[1] !== count) { lost.push(f.key); continue }
    ;(f.mesh.geometry.attributes.aL0.array as any).set(data.subarray(e[2], e[2] + count * 4))
    ;(f.mesh.geometry.attributes.aL1.array as any).set(data.subarray(e[2] + count * 4, e[2] + count * 8))
  }
  if (lost.length) console.warn('[powercut] needs a new bake: ' + lost.slice(0, 12).join(', ') + (lost.length > 12 ? ` and ${lost.length - 12} more` : ''))
  return true
}

/**
 * Indoors at night the light from the door falls off a thousandfold by the far wall. An eye that has waited sees that
 * as merely dim, a screen cannot, so skylight below a level is let fall off more gently. Outdoors keeps its own.
 */
const EVEN = 0.4
/** Out there the walls stay darker than the sky behind them, and whatever lies open to it, a ledge, the lane, catches more of it than a screen would show. */
const OUT = 0.08, SILL = -2.62
const bared = (v: number) => OUT * Math.pow(Math.max(0, v), 1.5)
const mid = new THREE.Vector3()
const outside = (m: THREE.Mesh) => { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.getCenter(mid).applyMatrix4(m.matrixWorld).z < SILL }
function lift(d: Float16Array, info: { probes: number; mirror?: number; list: [string, number, number][] }, texels: number) {
  const up = (i: number) => { const v = d[i]; if (v > 0 && v < EVEN) d[i] = EVEN * Math.sqrt(v / EVEN) }
  const out = new Map<string, boolean>()
  const open = new Uint8Array(texels)
  for (const f of fixed) {
    const o = outside(f.mesh)
    out.set(f.key, o)
    if (!f.shell || !o) continue
    const c = f.mesh.userData.chart
    for (let y = c.y - 1; y <= c.y + c.h; y++) open.fill(1, y * ATLAS + c.x - 1, y * ATLAS + c.x + c.w + 1)
  }
  for (let i = 0; i < texels; i++) { const k = texels * 4 + i * 4 + 1; if (open[i]) d[k] = bared(d[k]); else up(k) }
  for (const [key, n, from] of info.list) { const o = out.get(key); for (let i = 0; i < n; i++) { const k = from + n * 4 + i * 4 + 1; if (o) d[k] = bared(d[k]); else up(k) } }
  for (let i = 0; i < PROBES * 6; i++) { const k = info.probes + i * 8 + 5; if (at[Math.floor(i / 6)].z < SILL) d[k] = bared(d[k]); else up(k) }
  if (info.mirror) for (let i = 0; i < MIRROR * MIRROR * 2; i++) { const k = info.mirror + i * 8 + 5, v = d[k]; if (v > 0 && v < 0.03) d[k] = Math.sqrt(v * 0.03) }
}

// ---------- what shines back

function pano() {
  const t = new THREE.DataTexture(new Uint16Array(MIRROR * MIRROR * 8) as any, MIRROR * 2, MIRROR, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
const mirrorA = pano(), mirrorB = pano()
/** The room seen by its own floor: tube and bulb in one picture; television, sky and candlelight in the other. */
function reflect(d: Float16Array) {
  const a = new Float16Array(mirrorA.image.data!.buffer as ArrayBuffer), b = new Float16Array(mirrorB.image.data!.buffer as ArrayBuffer)
  for (let i = 0; i < MIRROR * MIRROR * 2; i++) {
    a[i * 4] = d[i * 8]; a[i * 4 + 1] = d[i * 8 + 1]; a[i * 4 + 2] = d[i * 8 + 2]; a[i * 4 + 3] = 1
    b[i * 4] = d[i * 8 + 3]; b[i * 4 + 1] = d[i * 8 + 5]; b[i * 4 + 2] = d[i * 8 + 6]; b[i * 4 + 3] = 1
  }
  mirrorA.needsUpdate = mirrorB.needsUpdate = true
}
const bent: any = getParallaxCorrectNormal(reflectVector as any, vec3(R.x1 - R.x0, R.h, R.z1 - R.z0), vec3(0, R.h / 2, 0))
const about = (r: any) => {
  const a: any = pmremTexture(mirrorA, bent, r), b: any = pmremTexture(mirrorB, bent, r)
  return a.rgb.mul(power.home).add((power.tv as any).mul(b.r)).add((power.sky as any).mul(b.g)).add((power.inside as any).mul(b.b))
}
/** What a sheet of glass shows of the room behind you. */
export const mirrored = (r: number): any => about(float(r))
class Shine extends THREE.LightingNode {
  constructor(public here: any, public most: any) { super() }
  setup(builder: any) {
    // a place that no light reaches has nothing bright to mirror either
    const open: any = this.here.g.div(power.home.mul(0.03).add(1e-5)).clamp(0.12, 1).toVar()
    const shone = about(roughness).mul(open)
    builder.context.radiance.addAssign(this.most ? shone.min(this.most) : shone)
    const coat = builder.context.lightingModel.clearcoatRadiance
    if (coat) coat.addAssign(about(clearcoatRoughness).mul(open))
    return undefined as any
  }
}

/** As bright as a scratched plate gets: under the tube, and under the sky. */
export const dull: any = power.home.mul(0.055).add((power.sky as any).mul(0.05))
/** Light for a material: baked, plus only those live lights that can reach it. `afar`: too far off to mirror our room. */
export function litBy(m: any, kind: 'shell' | 'vertex' | any, live: THREE.Light[], most: any = null, afar = false) {
  const here = kind === 'shell' ? onShell : kind === 'vertex' ? onVertex : kind
  m.lightMapNode = here
  m.setupEnvironment = () => afar ? null : new Shine(here, most)
  m.lightsNode = lights(live)
  // glass would be drawn, and compiled, once for each of its sides
  m.forceSinglePass = true
  return m
}
